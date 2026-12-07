import { categoryGuides, subcategoryConcepts } from "@/data/category-guides";
import { serviceGuide, subcategoryWhen } from "@/data/service-guides";
import type { Catalog } from "@/data/catalog";
import type { Category, Service, Subcategory } from "@/domain/types";
import { downloadDocument } from "@/lib/contractor-documents";
import { exportDirectory } from "../operations/directory-tools";

export type CatalogKind = "category" | "subcategory" | "service";
const headers: [string, number][] = [
  ["Nivel", 17],
  ["Identificador", 29],
  ["Nombre ES", 32],
  ["Nombre EN", 32],
  ["Padre", 25],
  ["Estado", 16],
  ["Orden", 12],
  ["Condados", 26],
  ["Ficha JSON", 70],
];
const kinds = {
  Categoría: "category",
  Subcategoría: "subcategory",
  Oficio: "service",
} as const;
const statuses = {
  Activo: "active",
  Inactivo: "inactive",
  Oculto: "hidden",
} as const;

function exportRows(catalog: Catalog) {
  function row(
    level: keyof typeof kinds,
    entry: Category | Subcategory | Service,
    parent: string,
    data: object,
  ) {
    const state =
      entry.status === "inactive"
        ? "Inactivo"
        : entry.status === "hidden"
          ? "Oculto"
          : "Activo";
    return [
      level,
      entry.id,
      entry.name.es,
      entry.name.en,
      parent,
      state,
      String(entry.sortOrder ?? ""),
      entry.counties?.join(", ") ?? "",
      JSON.stringify(data),
    ];
  }
  return [
    ...catalog.categories.map((entry) =>
      row("Categoría", entry, "", {
        description: entry.description,
        concept: entry.concept ?? categoryGuides[entry.id]?.concept,
        when: entry.when ?? categoryGuides[entry.id]?.when,
        excluded: entry.excluded,
        image: entry.image,
      }),
    ),
    ...catalog.subcategories.map((entry) =>
      row("Subcategoría", entry, entry.categoryId, {
        concept: entry.concept ?? subcategoryConcepts[entry.id],
        when: entry.when ?? subcategoryWhen(entry.id),
        image: entry.image,
      }),
    ),
    ...catalog.services.map((entry) => {
      const guide = serviceGuide(entry);
      return row("Oficio", entry, entry.subcategoryId, {
        additionalSubcategoryIds: entry.additionalSubcategoryIds ?? [],
        mode: entry.mode,
        scope: guide.scope,
        requirements: guide.requirements,
        completion: guide.completion,
        separate:
          guide.separate ??
          catalog.categories.find((item) => item.id === entry.categoryId)
            ?.excluded,
      });
    }),
  ];
}

export async function exportCatalog(catalog: Catalog, format: "xlsx" | "csv") {
  const rows = exportRows(catalog);
  if (format === "xlsx") {
    await exportDirectory({
      title: "Catálogo",
      file: "home-connect-catalogo",
      columns: headers,
      rows,
      format,
    });
    return;
  }
  const csv = [headers.map(([label]) => label), ...rows]
    .map((row) =>
      row
        .map(
          (cell) =>
            '"' +
            (/^[\s]*[=+@-]/.test(cell) ? "'" + cell : cell).replace(
              /"/g,
              '""',
            ) +
            '"',
        )
        .join(","),
    )
    .join("\r\n");
  downloadDocument(
    new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }),
    "home-connect-catalogo.csv",
  );
}

function parseCsv(source: string) {
  const data: string[][] = [];
  let cells: string[] = [],
    value = "",
    quoted = false;
  for (let index = 0; index < source.length; index++) {
    const character = source[index];
    if (character === '"') {
      if (quoted && source[index + 1] === '"') {
        value += '"';
        index++;
      } else if (quoted || !value.length) quoted = !quoted;
      else throw Error("Hay comillas inválidas en el CSV.");
    } else if (
      !quoted &&
      (character === "," || character === "\r" || character === "\n")
    ) {
      cells.push(value);
      value = "";
      if (character !== ",") {
        data.push(cells);
        cells = [];
        if (character === "\r" && source[index + 1] === "\n") index++;
      }
    } else value += character;
  }
  if (quoted) throw Error("Hay un campo sin cerrar en el CSV.");
  if (cells.length || value) data.push([...cells, value]);
  return data;
}

export async function readCatalog(file: File) {
  if (file.size > 2_000_000)
    throw Error("Selecciona un catálogo de hasta 2 MB.");
  let rows: string[][];
  if (/\.csv$/i.test(file.name))
    rows = parseCsv((await file.text()).replace(/^\ufeff/, ""));
  else if (/\.xlsx$/i.test(file.name)) {
    const {
      default: { Workbook },
    } = await import("exceljs");
    const workbook = new Workbook();
    await workbook.xlsx.load(await file.arrayBuffer());
    const sheet = workbook.worksheets[0];
    if (!sheet || sheet.rowCount > 1001)
      throw Error("El archivo debe contener entre 1 y 1.000 registros.");
    rows = [];
    sheet.eachRow({ includeEmpty: true }, (row) =>
      rows.push(headers.map((_, index) => row.getCell(index + 1).text)),
    );
  } else throw Error("Selecciona un archivo Excel (.xlsx) o CSV.");
  if (!headers.every(([label], index) => rows[0]?.[index]?.trim() === label))
    throw Error("Usa los encabezados de la exportación del catálogo.");
  const records = rows.slice(1).flatMap((columns, index) => {
    if (!columns.some((column) => column.trim())) return [];
    const [
      level,
      id,
      es,
      en,
      parent = "",
      status,
      position,
      counties = "",
      details,
    ] = columns.map((value) => value.trim().replace(/^'(?=\s*[=+@-])/, ""));
    const kind = kinds[level as keyof typeof kinds];
    const state = statuses[status as keyof typeof statuses];
    if (
      !kind ||
      !id ||
      !es ||
      !en ||
      !state ||
      (position && !/^\d+$/.test(position))
    )
      throw Error(
        "Revisa el nivel, identificador, nombres, estado y orden en la fila " +
          (index + 2) +
          ".",
      );
    let content: unknown;
    try {
      content = details ? JSON.parse(details) : {};
    } catch {
      throw Error(
        "La ficha JSON de la fila " +
          (index + 2) +
          " tiene un formato inválido.",
      );
    }
    if (!content || Array.isArray(content) || typeof content !== "object")
      throw Error(
        "La ficha JSON debe ser un objeto en la fila " + (index + 2) + ".",
      );
    return [
      {
        ...content,
        kind,
        id,
        name: { es, en },
        status: state,
        ...(position ? { sortOrder: Number(position) } : {}),
        ...(kind === "subcategory"
          ? { categoryId: parent }
          : kind === "service"
            ? { subcategoryId: parent }
            : {}),
        counties: counties
          ? counties.split(",").map((value) => value.trim())
          : [],
      },
    ];
  });
  if (!records.length || records.length > 1000)
    throw Error("El archivo debe contener entre 1 y 1.000 registros.");
  return records;
}
