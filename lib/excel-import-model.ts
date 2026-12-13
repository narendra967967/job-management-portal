// What importing an Excel file would do, for the shared import window
// (components/admin/ui/excel-import.tsx): How-to guides and Email templates.

export interface ExcelImportRow {
  /** Its row in the file. */
  row: number;
  /** The guide's URL id, or the email's key. */
  id: string;
  title: string;
  /** skipped: left as it is here, and why. problem: stops the whole import. */
  kind: "new" | "changed" | "same" | "skipped" | "problem";
  notes: string[];
  warning?: string;
}

export interface ExcelImportPreview {
  rows: ExcelImportRow[];
  /** Things here that the file doesn't have, when that's worth saying. They're never touched. */
  notInFile: string[];
  orderChanges: boolean;
  /** No row has a problem. */
  ready: boolean;
}

/** A file for the browser to save, as base64. */
export interface ExcelFile {
  name: string;
  file: string;
}

export type ExcelPreviewResult = { ok: true; preview: ExcelImportPreview } | { ok: false; error: string };
export type ExcelImportResult = { ok: true; added: number; updated: number; backup: ExcelFile | null } | { ok: false; error: string };
