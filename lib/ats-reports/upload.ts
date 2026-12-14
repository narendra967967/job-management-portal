import "server-only";

// A resume or job description uploaded for an ATS check, in the app or on the
// public page: the same checks as a resume in Settings (size, name and what the
// bytes really are), then its text.

import { resumeBytesMatch, type ResumeExt } from "@/lib/resume-file";
import { extractResumeText } from "@/lib/resume-extract";
import { ATS_FORM_LIMITS as L } from "./model";

export type Upload = { ok: true; label: string; fileName: string; ext: ResumeExt; bytes: Buffer; text: string } | { ok: false; error: string };

export async function readResumeUpload(file: unknown, what: "resume" | "job description"): Promise<Upload> {
  if (!(file instanceof File) || !file.size) return { ok: false, error: "Choose a PDF or Word (.docx) file." };
  if (file.size > L.fileMb * 1024 * 1024) return { ok: false, error: `The file is over ${L.fileMb} MB.` };
  const ext = (file.name.split(".").pop() ?? "").toLowerCase();
  if (ext === "doc") return { ok: false, error: "This is an old Word file (.doc). Open it in Word, save it as .docx or PDF, and upload that." };
  if (ext !== "pdf" && ext !== "docx") return { ok: false, error: "Only PDF and Word (.docx) files work." };
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!resumeBytesMatch(ext, bytes)) return { ok: false, error: `That file isn't a real ${ext === "pdf" ? "PDF" : "Word (.docx)"} file. Save or export it again, then upload it.` };
  let text = "";
  try {
    text = await extractResumeText(bytes, ext);
  } catch {
    // Scanned or damaged: the length check below says so.
  }
  const min = what === "resume" ? L.minText : L.minJd;
  if (text.trim().length < min) return { ok: false, error: "We couldn't read the text in this file. It may be a scanned picture. Try another file, or paste the text." };
  return { ok: true, label: file.name.replace(/\.[^.]+$/, "").slice(0, 120) || "Resume", fileName: file.name.slice(0, 200), ext, bytes, text };
}
