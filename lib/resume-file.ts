// Résumé files (security roadmap S14): a file is accepted only if its bytes
// really are the format its name says, and its type is always set from that
// format, never from what the browser claims. A file named résumé.pdf that is
// really a web page can't be stored, and a stored file is never handed back
// labeled as something a browser would run. Server-side only by use, but safe
// to import anywhere (no Node APIs beyond Buffer).

export const RESUME_MIME = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const;

export type ResumeExt = keyof typeof RESUME_MIME;

/** The type to store and serve for a résumé, from its checked extension. */
export function resumeMime(ext: string): string {
  return ext in RESUME_MIME ? RESUME_MIME[ext as ResumeExt] : "application/octet-stream";
}

/**
 * Whether the bytes are the format the extension says.
 * - PDF: "%PDF-" in the first 1 KB (the spec allows a little junk before it).
 * - DOCX: a ZIP file (starts "PK\x03\x04") that contains the "word/" part
 *   every Word document has; file names inside a ZIP are stored as plain text.
 */
export function resumeBytesMatch(ext: string, bytes: Buffer): boolean {
  if (ext === "pdf") return bytes.subarray(0, 1024).includes("%PDF-");
  if (ext === "docx") {
    const zip = bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
    return zip && bytes.includes("word/");
  }
  return false;
}
