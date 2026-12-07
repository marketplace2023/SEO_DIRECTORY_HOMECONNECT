import { z } from "zod";
import {
  builtInCatalog,
  catalogStates,
  currentCatalog,
  installCatalog,
  type Catalog,
} from "../src/data/catalog";
import { registrationCounties } from "../src/data/us-areas";
import { platformAllows } from "../src/domain/platform-roles";
import type { Category, Service, Subcategory } from "../src/domain/types";
import type { AuthUser } from "../src/auth/types";
import type { Database } from "./database/database";
import { tables } from "./database/tables";

const identifier = z
  .string()
  .trim()
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const name = z.object({
  es: z.string().trim().min(2).max(140),
  en: z.string().trim().min(2).max(140),
});
const paragraph = z.object({
  es: z.string().trim().min(5).max(3000),
  en: z.string().trim().min(5).max(3000),
});
const image = z
  .string()
  .trim()
  .max(1500)
  .refine((value) => {
    if (
      /^\/(CATEGORY_PICS|category-art)\/[a-z0-9/_-]+\.(jpg|jpeg|png|webp|svg)$/i.test(
        value,
      )
    )
      return true;
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password;
    } catch {
      return false;
    }
  }, "Usa una imagen del catálogo o una URL HTTPS.");
const configuration = {
  status: z.enum(catalogStates).optional(),
  sortOrder: z.number().int().min(0).max(100000).optional(),
  counties: z
    .array(z.enum(registrationCounties))
    .max(registrationCounties.length)
    .optional(),
};
const common = { id: identifier, name, create: z.boolean(), ...configuration };
const edits = z.discriminatedUnion("kind", [
  z.object({
    ...common,
    kind: z.literal("category"),
    description: paragraph,
    concept: paragraph,
    when: paragraph,
    excluded: paragraph,
    image,
  }),
  z.object({
    ...common,
    kind: z.literal("subcategory"),
    categoryId: identifier,
    concept: paragraph,
    when: paragraph,
    image,
  }),
  z.object({
    ...common,
    kind: z.literal("service"),
    subcategoryId: identifier,
    additionalSubcategoryIds: z.array(identifier).max(30),
    mode: z.enum([
      "installation",
      "repair",
      "maintenance",
      "assessment",
      "design",
      "cleaning",
    ]),
    scope: paragraph,
    requirements: paragraph,
    completion: paragraph,
    separate: paragraph,
  }),
]);

async function overlay<T extends { id: string }>(
  db: Database,
  table: string,
  kind: string,
  base: T[],
) {
  const records = new Map(base.map((record) => [record.id, record]));
  const { rows } = await db.sql.query<{ data: T }>(
    `SELECT data FROM ${table} WHERE namespace='__catalog__' AND kind=$1 ORDER BY position,id`,
    [`${kind}_edit`],
  );
  for (const { data } of rows) records.set(data.id, data);
  return [...records.values()];
}

export async function loadStoredCatalog(db: Database) {
  const [categories, subcategories, services] = await Promise.all([
    overlay(db, tables.categories, "category", builtInCatalog.categories),
    overlay(db, tables.categories, "subcategory", builtInCatalog.subcategories),
    overlay(db, tables.services, "service", builtInCatalog.services),
  ]);
  installCatalog({ categories, subcategories, services });
}

type Kind = z.infer<typeof edits>["kind"];
type Entry = Category | Subcategory | Service;
type Edit = z.infer<typeof edits>;
const kinds = ["category", "subcategory", "service"] as const;
const settings = z.object({
  action: z.literal("configure"),
  kind: z.enum(kinds),
  id: identifier,
  ...configuration,
});
const imports = z.object({
  action: z.literal("import"),
  records: z.array(z.record(z.string(), z.unknown())).min(1).max(1000),
});
class CatalogError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}
function collectionFor(catalog: Catalog, kind: Kind) {
  return kind === "category"
    ? catalog.categories
    : kind === "subcategory"
      ? catalog.subcategories
      : catalog.services;
}
function validateEdit(catalog: Catalog, input: Edit): Entry {
  const { kind, create, ...record } = input;
  const previous = collectionFor(catalog, kind).find(
    (row) => row.id === record.id,
  );
  if (create && previous)
    throw new CatalogError("Ese identificador ya existe.", 409);
  if (!create && !previous)
    throw new CatalogError("Registro del catálogo no encontrado.", 404);
  const metadata = create ? { createdAt: new Date().toISOString() } : {};
  if ("description" in record) {
    const current = previous as Category | undefined;
    return {
      ...metadata,
      ...current,
      ...record,
      reference:
        current?.reference ??
        Math.max(0, ...catalog.categories.map((row) => row.reference)) + 1,
      illustration: current?.illustration ?? record.image,
      included: current?.included ?? [],
    };
  }
  if ("categoryId" in record) {
    const current = previous as Subcategory | undefined;
    if (
      (current && current.categoryId !== record.categoryId) ||
      !catalog.categories.some((row) => row.id === record.categoryId)
    )
      throw new CatalogError(
        "Selecciona una categoría válida para la subcategoría.",
      );
    return { ...metadata, ...current, ...record };
  }
  const current = previous as Service | undefined;
  const area = catalog.subcategories.find(
    (item) => item.id === record.subcategoryId,
  );
  if (!area || (current && current.subcategoryId !== area.id))
    throw new CatalogError("Selecciona una subcategoría principal válida.");
  const extra = [...new Set(record.additionalSubcategoryIds)].filter(
    (id) => id !== area.id,
  );
  if (extra.some((id) => !catalog.subcategories.some((item) => item.id === id)))
    throw new CatalogError("Hay subcategorías relacionadas que no existen.");
  return {
    ...metadata,
    ...current,
    ...record,
    categoryId: area.categoryId,
    additionalSubcategoryIds: extra,
  };
}
function parse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const result = schema.safeParse(raw);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  throw new CatalogError(
    "Revisa " +
      (issue.path.join(".") || "los datos del catálogo") +
      ". " +
      issue.message,
  );
}
export async function catalogRoutes(
  method: "GET" | "POST",
  body: unknown,
  db: Database,
  user: AuthUser | null,
  send: (status: number, data: unknown) => void,
) {
  if (method === "GET") {
    send(200, currentCatalog());
    return;
  }
  if (
    user?.role !== "admin" ||
    !platformAllows(user.platformAccess, "catalog", true)
  ) {
    send(user ? 403 : 401, {
      error: "Se requiere acceso de gestión para editar el catálogo.",
    });
    return;
  }
  const catalog = structuredClone(currentCatalog());
  const writes: { kind: Kind; data: Entry; position: number }[] = [];
  function stage(kind: Kind, data: Entry) {
    const collection = collectionFor(catalog, kind) as Entry[];
    const position = collection.findIndex((row) => row.id === data.id);
    if (position < 0) collection.push(data);
    else collection[position] = data;
    writes.push({
      kind,
      data,
      position: position < 0 ? collection.length - 1 : position,
    });
  }
  try {
    const action = (body as { action?: string } | null)?.action;
    let status = 200;
    if (action === "configure") {
      const input = parse(settings, body);
      const previous = collectionFor(catalog, input.kind).find(
        (row) => row.id === input.id,
      );
      if (!previous)
        throw new CatalogError("Registro del catálogo no encontrado.", 404);
      const { action: _action, kind, ...fields } = input;
      stage(kind, { ...previous, ...fields });
    } else if (action === "import") {
      const { records } = parse(imports, body);
      const seen = new Set<string>();
      const ordered = records
        .map((raw, index) => ({ raw, index }))
        .sort(
          (a, b) =>
            kinds.indexOf(a.raw.kind as Kind) -
            kinds.indexOf(b.raw.kind as Kind),
        );
      for (const { raw, index } of ordered) {
        try {
          const kind = parse(z.enum(kinds), raw.kind);
          const key = kind + ":" + raw.id;
          if (seen.has(key))
            throw new CatalogError("Identificador repetido en el archivo.");
          seen.add(key);
          const previous = collectionFor(catalog, kind).find(
            (item) => item.id === raw.id,
          );
          const merged = { ...previous, ...raw, kind, create: !previous };
          stage(kind, validateEdit(catalog, parse(edits, merged)));
        } catch (cause) {
          if (!(cause instanceof CatalogError)) throw cause;
          throw new CatalogError(
            "Fila " + (index + 2) + ": " + cause.message,
            cause.status,
          );
        }
      }
    } else {
      const input = parse(edits, body);
      stage(input.kind, validateEdit(catalog, input));
      if (input.create) status = 201;
    }
    await db.sql.transaction(async (tx) => {
      for (const { kind, data, position } of writes) {
        const table = kind === "service" ? tables.services : tables.categories;
        await tx.query(
          "INSERT INTO " +
            table +
            "(namespace,id,position,kind,data) VALUES('__catalog__',$1,$2,$3,$4) ON CONFLICT(namespace,kind,id) DO UPDATE SET data=excluded.data",
          [data.id, position, kind + "_edit", JSON.stringify(data)],
        );
      }
    });
    installCatalog(catalog);
    send(status, currentCatalog());
  } catch (cause) {
    if (!(cause instanceof CatalogError)) throw cause;
    send(cause.status, { error: cause.message });
  }
}
