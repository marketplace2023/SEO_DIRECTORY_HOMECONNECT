import { downloadDocument, downloadPdf } from "@/lib/contractor-documents";
import { credentialDate } from "@/domain/credentials";

const calendar = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/New_York",
});
const months = new Intl.DateTimeFormat("es-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const number = new Intl.NumberFormat("es-US");

export function RegistrationChart({
  dates,
}: {
  dates: (string | undefined)[];
}) {
  const [year, month] = credentialDate().split("-").map(Number);
  const counts = new Map<string, number>();
  for (const date of dates) {
    if (!date) continue;
    const key = calendar.format(new Date(date)).slice(0, 7);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const lastSix = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 6 + index, 1));
    return {
      label: months.format(date),
      count: counts.get(date.toISOString().slice(0, 7)) ?? 0,
    };
  });
  const peak = Math.max(1, ...lastSix.map(({ count }) => count));
  return (
    <>
      <ul className="owner-registration">
        {lastSix.map(({ label, count }) => (
          <li key={label}>
            <span className="owner-registration-cell">
              <b>{number.format(count)}</b>
              <i
                aria-hidden="true"
                style={{ height: Math.round((70 * count) / peak) }}
              />
            </span>
            <small>{label}</small>
          </li>
        ))}
      </ul>
      {dates.some((date) => !date) && (
        <small>Los registros sin fecha se incluyen en el total.</small>
      )}
    </>
  );
}

export async function exportDirectory({
  title,
  file,
  columns,
  rows,
  format,
}: {
  title: string;
  file: string;
  columns: [label: string, width: number][];
  rows: string[][];
  format: "pdf" | "xlsx";
}) {
  if (format === "pdf") {
    await downloadPdf(file, "HOME CONNECT · " + title, [
      number.format(rows.length) + " registros en la selección",
      columns.map(([label]) => label).join("  |  "),
      ...rows.map((row) => row.join("  |  ")),
    ]);
    return;
  }
  const {
    default: { Workbook },
  } = await import("exceljs");
  const workbook = new Workbook();
  const sheet = workbook.addWorksheet(title, {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  sheet.columns = columns.map(([header, width]) => ({ header, width }));
  sheet.addRows(rows);
  sheet.getRow(1).font = { bold: true };
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: rows.length + 1, column: columns.length },
  };
  const bytes = await workbook.xlsx.writeBuffer();
  downloadDocument(
    new Blob([new Uint8Array(bytes)], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    file + ".xlsx",
  );
}
