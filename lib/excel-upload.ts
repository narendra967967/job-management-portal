import "server-only";

import { XlsxError } from "@/lib/xlsx";

const FILE_MAX = 5 * 1024 * 1024;

/** The Excel file from an import form. */
export async function uploadedExcel(form: unknown): Promise<Buffer> {
  const file = form instanceof FormData ? form.get("file") : null;
  if (!(file instanceof File) || !file.size) throw new XlsxError("Pick an Excel file.");
  if (file.size > FILE_MAX) throw new XlsxError("That file is over 5 MB.");
  return Buffer.from(await file.arrayBuffer());
}

/** What to tell the admin. Only our own messages; anything else goes to the log. */
export function excelError(e: unknown, what: string): string {
  if (e instanceof XlsxError) return e.message;
  console.error(`[${what}] import:`, e instanceof Error ? e.message : e);
  return "That file couldn't be read.";
}

/** "how-to-guides-2026-12-13.xlsx", for the browser to save. */
export const excelFile = (name: string, file: Buffer) => ({ name: `${name}-${new Date().toISOString().slice(0, 10)}.xlsx`, file: file.toString("base64") });
