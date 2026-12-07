import type { CoverageZip } from "@/domain/admin-operations";
import { zipStatus, type CoverageStatus } from "@/domain/coverage-network";
import { downloadDocument } from "@/lib/contractor-documents";
import { exportDirectory } from "../operations/directory-tools";

const columns: [string, number][] = [
  ["ZIP", 13],
  ["Ciudad ID", 28],
  ["Estado", 16],
];
const statuses = {
  active: "Activo",
  inactive: "Inactivo",
  hidden: "Oculto",
} as const;

export async function exportZips(zips: CoverageZip[], format: "csv" | "xlsx") {
  const rows = zips.map((zip) => [
    zip.zip,
    zip.cityId,
    statuses[zipStatus(zip)],
  ]);
  if (format === "xlsx") {
    await exportDirectory({
      title: "Códigos ZIP",
      file: "home-connect-zip",
      columns,
      rows,
      format,
    });
    return;
  }
  const csv = [columns.map(([title]) => title), ...rows]
    .map((row) => row.map((value) => '"' + value + '"').join(","))
    .join("\r\n");
  downloadDocument(
    new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
    "home-connect-zip.csv",
  );
}

export async function importZips(file: File) {
  if (file.size > 500_000) throw Error("El archivo debe pesar hasta 500 KB.");
  let rows: string[][];
  if (/\.xlsx$/i.test(file.name)) {
    const {
      default: { Workbook },
    } = await import("exceljs");
    const book = new Workbook();
    await book.xlsx.load(await file.arrayBuffer());
    const sheet = book.worksheets[0];
    if (!sheet || sheet.rowCount > 1001)
      throw Error("Usa una hoja con un máximo de 1.000 códigos ZIP.");
    rows = [];
    sheet.eachRow({ includeEmpty: true }, (row) =>
      rows.push(columns.map((_, index) => row.getCell(index + 1).text.trim())),
    );
  } else if (/\.csv$/i.test(file.name)) {
    rows = (await file.text())
      .replace(/^\ufeff/, "")
      .trim()
      .split(/\r?\n/)
      .map((line) =>
        line.split(/[;,]/).map((cell) => cell.trim().replace(/^"(.*)"$/, "$1")),
      );
  } else throw Error("Selecciona un archivo Excel (.xlsx) o CSV.");
  if (!columns.every(([title], index) => rows[0]?.[index] === title))
    throw Error("Usa las columnas ZIP, Ciudad ID y Estado.");
  const result = rows.slice(1).flatMap((row, index) => {
    if (!row.some(Boolean)) return [];
    const [zip, cityId, label] = row;
    const status = Object.entries(statuses).find(
      ([, name]) => name.toLowerCase() === label?.toLowerCase(),
    )?.[0] as CoverageStatus | undefined;
    if (
      !/^\d{5}$/.test(zip ?? "") ||
      !/^[a-z0-9-]{1,80}$/.test(cityId ?? "") ||
      !status
    )
      throw Error(
        "Revisa el ZIP, el identificador de ciudad y el estado de la fila " +
          (index + 2) +
          ".",
      );
    return [{ zip, cityId, status, active: status === "active" }];
  });
  if (!result.length || result.length > 1000)
    throw Error("Selecciona entre 1 y 1.000 códigos ZIP.");
  return result;
}
