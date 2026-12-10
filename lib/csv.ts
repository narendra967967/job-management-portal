// Download rows as a CSV file in the browser (the data table rule's Export).
// Cells that start like a formula (= + - @) get a leading apostrophe, so a
// spreadsheet never runs them.

export function downloadCsv(fileName: string, header: string[], rows: (string | number)[][]): void {
  const cell = (v: string | number) => {
    const s = String(v).replace(/^[=+\-@]/, "'$&");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [header, ...rows].map((r) => r.map(cell).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Paise as plain rupees for a CSV cell ("1234.5"). */
export const csvRupees = (paise: number) => String(paise / 100);
