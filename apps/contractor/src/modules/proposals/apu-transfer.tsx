import { useState, type FormEvent } from "react";
import { workUnits, type WorkItem } from "@/domain/contractor-estimates";
import { copy } from "@/components/ecosystem/primitives";
import type { Language } from "@/domain/types";
import { downloadDocument } from "@/lib/contractor-documents";

const columns = [
  "code",
  "description",
  "unit",
  "category",
  "yield_per_shift",
  "overhead_pct",
  "profit_pct",
  "active",
  "resource_type",
  "resource_name",
  "resource_unit",
  "resource_quantity",
  "resource_rate_usd",
  "per_shift",
];
const keys = ["material", "labor", "equipment"];
const catalogColumns = [
  "subcategory",
  "notes",
  "custom",
  "review",
  "base_price_usd",
  "price_source",
];
type Imported = Omit<WorkItem, "id">;
const text = (value: unknown) =>
  typeof value === "string" || typeof value === "number"
    ? String(value).trim()
    : "";

async function readApuFile(file: File) {
  if (file.size > 2_000_000) throw Error("El archivo supera 2 MB.");
  let rows: unknown[][] = [];
  if (/\.xlsx$/i.test(file.name)) {
    const {
      default: { Workbook },
    } = await import("exceljs");
    const book = new Workbook();
    await book.xlsx.load(await file.arrayBuffer());
    book.worksheets[0]?.eachRow((row, index) => {
      if (index > 10001)
        throw Error("Divide el archivo en lotes de hasta 10.000 recursos.");
      rows.push(
        [...columns, ...catalogColumns].map((_, i) => row.getCell(i + 1).value),
      );
    });
  } else if (/\.csv$/i.test(file.name)) {
    const { default: Papa } = await import("papaparse");
    const parsed = Papa.parse<string[]>(await file.text(), {
      skipEmptyLines: "greedy",
    });
    if (parsed.errors.length || parsed.data.length > 10001)
      throw Error("Revisa el CSV o divídelo en lotes más pequeños.");
    rows = parsed.data;
  } else throw Error("Selecciona un archivo CSV o XLSX.");
  const header = rows.shift();
  if (
    !header ||
    columns.some(
      (column, index) => text(header[index]).replace(/^\uFEFF/, "") !== column,
    )
  )
    throw Error("El archivo debe usar las columnas de la plantilla APU.");
  const hasCatalog = catalogColumns.every(
    (column, index) => text(header[columns.length + index]) === column,
  );
  const items = new Map<string, Imported>();
  const parse = (value: unknown) => {
    const string = text(value);
    return /^\d+(\.\d+)?$/.test(string) ? Number(string) : NaN;
  };
  const restore = (value: unknown) => text(value).replace(/^'(?=[=+@-])/, "");
  for (const [index, row] of rows.entries()) {
    const [
      codeRaw,
      description,
      unit,
      category,
      output,
      indirect,
      profit,
      active,
      kind,
      name,
      resourceUnit,
      qty,
      rate,
      perShift,
      subcategory,
      notes,
      custom,
      review,
      basePrice,
      source,
    ] = row;
    const code = restore(codeRaw).toUpperCase();
    const terms = {
      category: restore(category),
      yieldPerShift: Math.round(parse(output) * 1000),
      overheadBps: Math.round(parse(indirect) * 100),
      profitBps: Math.round(parse(profit) * 100),
    };
    const type = text(kind) as NonNullable<
      WorkItem["resources"]
    >[number]["kind"];
    const hasResource = [kind, name, resourceUnit, qty, rate, perShift].some(
      (value) => text(value) !== "",
    );
    if (
      !code ||
      !restore(description) ||
      !workUnits.includes(text(unit) as WorkItem["unit"]) ||
      !["0", "1"].includes(text(active)) ||
      (hasResource &&
        (!keys.includes(type) ||
          !restore(name) ||
          !restore(resourceUnit) ||
          !["0", "1"].includes(text(perShift)) ||
          !(parse(qty) > 0) ||
          !(parse(rate) > 0))) ||
      (!hasResource && (!hasCatalog || !(parse(basePrice) > 0))) ||
      (hasCatalog &&
        (!["0", "1"].includes(text(custom)) ||
          !["0", "1"].includes(text(review)))) ||
      ![terms.yieldPerShift, terms.overheadBps, terms.profitBps].every(
        Number.isFinite,
      )
    )
      throw Error("Revisa los datos de la fila " + (index + 2) + ".");
    const group = {
      code,
      description: restore(description),
      unit: text(unit) as WorkItem["unit"],
      active: text(active) === "1",
      apu: terms,
      catalog: hasCatalog
        ? {
            subcategory: restore(subcategory),
            notes: restore(notes),
            custom: text(custom) === "1",
            review: text(review) === "1",
          }
        : undefined,
      priceSource: restore(source),
      unitPriceCents: hasResource ? 1 : Math.round(parse(basePrice) * 100),
      resources: [] as NonNullable<WorkItem["resources"]>,
    };
    const item = items.get(code) ?? group;
    if (
      item.description !== group.description ||
      item.unit !== group.unit ||
      item.active !== group.active ||
      item.priceSource !== group.priceSource ||
      item.unitPriceCents !== group.unitPriceCents ||
      JSON.stringify(item.catalog) !== JSON.stringify(group.catalog) ||
      (items.has(code) && (!hasResource || !item.resources?.length)) ||
      JSON.stringify(item.apu) !== JSON.stringify(group.apu)
    )
      throw Error(
        "Los datos de la partida deben coincidir en cada fila de " + code + ".",
      );
    if (hasResource)
      item.resources!.push({
        kind: type,
        description: restore(name),
        unit: restore(resourceUnit),
        quantity: Math.round(parse(qty) * 1000),
        rateCents: Math.round(parse(rate) * 100),
        perShift: text(perShift) === "1",
      });
    items.set(code, item);
  }
  if (!items.size || items.size > 500)
    throw Error("Incluye entre 1 y 500 APUs.");
  return [...items.values()];
}

export function ApuTransfer({
  items,
  language,
  save,
  example,
  fullCatalog = false,
}: {
  items: WorkItem[];
  language: Language;
  save: (items: Imported[]) => Promise<void>;
  example: WorkItem;
  fullCatalog?: boolean;
}) {
  const t = copy(language);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [pending, setPending] = useState<Imported[]>([]),
    [busy, setBusy] = useState(false);
  async function write(format: "csv" | "xlsx", template = false) {
    const headings = fullCatalog ? [...columns, ...catalogColumns] : columns;
    const rows = [
      headings,
      ...(template ? [example] : items).flatMap((item) =>
        (item.resources?.length
          ? item.resources
          : fullCatalog
            ? [undefined]
            : []
        ).map((r) => [
          item.code,
          item.description,
          item.unit,
          item.apu?.category ?? "",
          (item.apu?.yieldPerShift ?? 1000) / 1000,
          (item.apu?.overheadBps ?? 0) / 100,
          (item.apu?.profitBps ?? 0) / 100,
          item.active ? 1 : 0,
          r?.kind ?? "",
          r?.description ?? "",
          r?.unit ?? "",
          r ? r.quantity / 1000 : "",
          r ? r.rateCents / 100 : "",
          r ? (r.perShift ? 1 : 0) : "",
          ...(fullCatalog
            ? [
                item.catalog?.subcategory ?? "",
                item.catalog?.notes ?? "",
                item.catalog?.custom ? 1 : 0,
                item.catalog?.review ? 1 : 0,
                item.unitPriceCents / 100,
                item.priceSource,
              ]
            : []),
        ]),
      ),
    ];
    const name = template
      ? fullCatalog
        ? "plantilla-partidas-home-connect"
        : "plantilla-apu-home-connect"
      : fullCatalog
        ? "catalogo-partidas-home-connect"
        : "catalogo-apu-home-connect";
    try {
      if (format === "csv") {
        const { default: Papa } = await import("papaparse");
        downloadDocument(
          new Blob(["\uFEFF", Papa.unparse(rows, { escapeFormulae: true })], {
            type: "text/csv;charset=utf-8",
          }),
          name + ".csv",
        );
      } else {
        const {
          default: { Workbook },
        } = await import("exceljs");
        const book = new Workbook(),
          sheet = book.addWorksheet("APU");
        sheet.addRows(rows);
        sheet.getRow(1).font = { bold: true };
        headings.forEach((_, index) => {
          sheet.getColumn(index + 1).width =
            index === 1 || index === 9 ? 42 : 21;
        });
        downloadDocument(
          new Blob([new Uint8Array(await book.xlsx.writeBuffer())], {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          }),
          name + ".xlsx",
        );
      }
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pending.length || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await save(pending);
      setNotice(
        (fullCatalog
          ? t("Partidas importadas: ", "Imported work items: ")
          : t("APUs importados: ", "Imported estimates: ")) + pending.length,
      );
      setPending([]);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="apu-panel">
      <h2>
        {fullCatalog
          ? t("Importar y exportar partidas", "Import and export work items")
          : t("Importar y exportar APUs", "Import and export unit analyses")}
      </h2>
      <div className="apu-pad apu-flow">
        <p>
          {fullCatalog
            ? t(
                "Usa la plantilla del catálogo. Las partidas con recursos llevan una fila por recurso; las partidas de precio manual llevan una sola fila.",
                "Use the catalog template. Enter one row per resource, or a single row for a manually priced item.",
              )
            : t(
                "Usa una fila por recurso. Para intercambiar datos de LuloWin, coloca su exportación tabular en las columnas de la plantilla.",
                "Use one row per resource. To exchange LuloWin data, copy its tabular export into the template columns.",
              )}
        </p>
        <div className="apu-actions">
          <button onClick={() => void write("xlsx", true)}>
            {t("Plantilla Excel", "Excel template")}
          </button>
          <button onClick={() => void write("csv", true)}>
            {t("Plantilla CSV", "CSV template")}
          </button>
          <button
            disabled={
              fullCatalog
                ? !items.length
                : !items.some((i) => i.resources?.length)
            }
            onClick={() => void write("xlsx")}
          >
            {t("Exportar Excel", "Export Excel")}
          </button>
          <button
            disabled={
              fullCatalog
                ? !items.length
                : !items.some((i) => i.resources?.length)
            }
            onClick={() => void write("csv")}
          >
            {t("Exportar CSV", "Export CSV")}
          </button>
        </div>
        <form onSubmit={apply} className="apu-flow">
          <label>
            {t("Archivo CSV o Excel", "CSV or Excel file")}
            <input
              type="file"
              accept=".csv,.xlsx"
              disabled={busy}
              onChange={async (e) => {
                const input = e.currentTarget,
                  file = input.files?.[0];
                input.value = "";
                setPending([]);
                setError("");
                setNotice("");
                if (!file) return;
                setBusy(true);
                try {
                  setPending(await readApuFile(file));
                } catch (cause) {
                  setError((cause as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            />
          </label>
          {pending.length > 0 && (
            <>
              <p>
                {pending.length}{" "}
                {fullCatalog
                  ? t(
                      "partidas listas para importar:",
                      "work items ready to import:",
                    )
                  : t(
                      "APUs listos para importar:",
                      "APUs ready to import:",
                    )}{" "}
                {pending
                  .slice(0, 8)
                  .map((item) => item.code)
                  .join(", ")}
                {pending.length > 8 && "…"}
              </p>
              <button className="apu-primary" disabled={busy}>
                {t("Confirmar importación", "Confirm import")}
              </button>
            </>
          )}
        </form>
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </section>
  );
}
