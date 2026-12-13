import "server-only";

// Email wording as an Excel file, to carry it from one environment to another
// (admin → Email templates → Export / Import). One row per email, known by its
// key. Only rows marked Edited are imported: an email the file has on its default
// wording is left as it is here, so an export from a site where little was
// changed can't wipe what was written on this one.

import { prepareWording } from "@/lib/email-templates";
import { EMAIL_TEMPLATES, sameContent, templateByKey, type EmailTemplateContent, type EmailTemplateDef, type TemplateState } from "@/lib/email-templates-model";
import type { ExcelImportPreview, ExcelImportRow } from "@/lib/excel-import-model";
import { readXlsx, writeXlsx, XlsxError } from "@/lib/xlsx";

const SHEET = "Email templates";
const HEADS = ["Key", "Email", "Wording", "Subject", "Heading", "Message", "Button label", "Footer note"] as const;

export function templatesToXlsx(states: TemplateState[]): Buffer {
  return writeXlsx(
    SHEET,
    [
      // For whoever edits the file: what each email can use. Not read back.
      [...HEADS, "Placeholders (* needed)"],
      ...states.flatMap((s) => {
        const def = templateByKey(s.key);
        if (!def) return [];
        const c = s.content;
        return [[def.key, def.name, s.edited ? "Edited" : "Default", c.subject, c.heading, c.bodyHtml, c.buttonLabel ?? "", c.footerNote, def.placeholders.map((p) => `{{${p.key}}}${p.required ? "*" : ""}`).join(" ")]];
      }),
    ],
    [28, 40, 10, 46, 40, 80, 24, 46, 50],
  );
}

const lines = (s: string) => s.replace(/\r\n?/g, "\n");

/** What importing this file would do here, without doing it. */
export function planTemplatesImport(file: Buffer, states: TemplateState[]): { preview: ExcelImportPreview; changes: { def: EmailTemplateDef; content: EmailTemplateContent }[] } {
  const [head, ...rows] = readXlsx(file, SHEET);
  if (!head) throw new XlsxError("That file is empty.");
  const at = (name: string) => head.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase());
  const missing = HEADS.filter((h) => h !== "Email" && at(h) < 0);
  if (missing.length) throw new XlsxError(`This isn't an email templates export: ${missing.length === 1 ? "the column" : "the columns"} ${missing.map((m) => `"${m}"`).join(", ")} ${missing.length === 1 ? "is" : "are"} missing.`);
  if (!rows.length) throw new XlsxError("There are no emails in that file.");
  if (rows.length > EMAIL_TEMPLATES.length * 3) throw new XlsxError("That file has more rows than there are emails.");

  const now = new Map<string, TemplateState>(states.map((s) => [s.key, s]));
  const seen = new Set<string>();
  const changes: { def: EmailTemplateDef; content: EmailTemplateContent }[] = [];
  const out = rows.map((r, i): ExcelImportRow => {
    const get = (name: string) => lines(r[at(name)] ?? "");
    const key = get("Key").trim().toLowerCase();
    const def = templateByKey(key);
    const base = { row: i + 2, id: key, title: def?.name ?? (at("Email") >= 0 && get("Email").trim() ? get("Email").trim() : key || "(no key)") };
    const problem = (note: string): ExcelImportRow => ({ ...base, kind: "problem", notes: [note] });
    const skipped = (note: string): ExcelImportRow => ({ ...base, kind: "skipped", notes: [note] });
    if (!key) return problem("The key is missing.");
    if (seen.has(key)) return problem("This email is in the file twice.");
    seen.add(key);
    const state = def && now.get(def.key);
    if (!def || !state) return skipped("This site doesn't send this email. If the other site is on a newer version, deploy it here first");

    const wording = get("Wording").trim().toLowerCase();
    if (!["edited", "default"].includes(wording)) return problem(`Wording must be Edited or Default, not "${get("Wording").trim()}".`);
    const input = { subject: get("Subject").trim(), heading: get("Heading").trim(), bodyHtml: get("Message"), buttonLabel: def.defaults.buttonLabel === null ? null : get("Button label").trim(), footerNote: get("Footer note").trim() };
    if (wording === "default") {
      if (!sameText(input, def.defaults)) return skipped("Marked Default, but the text isn't this site's default wording. To use the text, write Edited in the Wording column");
      return state.edited ? skipped("The file has the default wording, and this one is edited here. Use Reset to default if you want the default") : { ...base, kind: "same", notes: [] };
    }

    const p = prepareWording(def, sameText(input, def.defaults) ? def.defaults : input);
    if ("error" in p) return problem(p.error);
    const was = state.content;
    if (sameText(p.content, was)) return { ...base, kind: "same", notes: [] };
    const fields: [keyof EmailTemplateContent, string][] = [
      ["subject", "subject"],
      ["heading", "heading"],
      ["bodyHtml", "message"],
      ["buttonLabel", "button label"],
      ["footerNote", "footer note"],
    ];
    changes.push({ def, content: p.content });
    const notes = [`New ${fields.filter(([k]) => lines(p.content[k] ?? "").trim() !== lines(was[k] ?? "").trim()).map(([, label]) => label).join(", ")}`];
    if (state.edited) notes.push("Replaces wording edited here");
    return { ...base, kind: "changed", notes };
  });
  return { preview: { rows: out, notInFile: [], orderChanges: false, ready: out.every((r) => r.kind !== "problem") }, changes };
}

/** The same once line endings and the spaces around a field are left out, which Excel can change. */
function sameText(a: EmailTemplateContent, b: EmailTemplateContent): boolean {
  const tidy = (c: EmailTemplateContent): EmailTemplateContent => ({
    subject: lines(c.subject).trim(),
    heading: lines(c.heading).trim(),
    bodyHtml: lines(c.bodyHtml).trim(),
    buttonLabel: c.buttonLabel === null ? null : lines(c.buttonLabel).trim(),
    footerNote: lines(c.footerNote).trim(),
  });
  return sameContent(tidy(a), tidy(b));
}
