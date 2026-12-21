// CSV for every export (the data table rule's Export, and the lead backup).
// Cells that start like a formula (= + - @, or a tab or line break before one)
// get a leading apostrophe, so a spreadsheet never runs them. Plain numbers,
// negative ones too, stay numbers. Use csvCell for every cell: a page with its
// own helper is what security pentest round 1 (L2) found.

export function csvCell(v: unknown): string {
  const raw = v == null ? "" : String(v);
  const s = /^-?\d+(\.\d+)?$/.test(raw) ? raw : raw.replace(/^[=+\-@\t\r]/, "'$&");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function downloadCsv(fileName: string, header: string[], rows: (string | number)[][]): void {
  const csv = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Paise as plain rupees for a CSV cell ("1234.5"). */
export const csvRupees = (paise: number) => String(paise / 100);
