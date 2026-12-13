import "server-only";

// A small Excel reader and writer: one sheet of text, which is all an export to
// move content between environments needs (How-to guides). An .xlsx is XML files
// in a zip, so Node's own zlib does the work and there's no package to keep safe.
// It reads files saved again by Excel, Google Sheets or LibreOffice too.

import { crc32, deflateRawSync, inflateRawSync } from "node:zlib";

/** The most text Excel keeps in one cell. */
export const CELL_MAX = 32_767;
/** A small file can unpack into a huge one, so reading stops here. */
const UNPACKED_MAX = 40 * 1024 * 1024;

export class XlsxError extends Error {}

/* ---------------- zip ---------------- */

function zip(files: { name: string; text: string }[]): Buffer {
  const parts: Buffer[] = [];
  const index: Buffer[] = [];
  let at = 0;
  for (const f of files) {
    const name = Buffer.from(f.name);
    const raw = Buffer.from(f.text);
    const body = deflateRawSync(raw);
    // Shared by both headers: version, UTF-8 names, deflate, a fixed date (January 1, 2026), sizes.
    const meta = Buffer.alloc(26);
    meta.writeUInt16LE(20, 0);
    meta.writeUInt16LE(0x0800, 2);
    meta.writeUInt16LE(8, 4);
    meta.writeUInt16LE(0, 6);
    meta.writeUInt16LE(((2026 - 1980) << 9) | (1 << 5) | 1, 8);
    meta.writeUInt32LE(crc32(raw), 10);
    meta.writeUInt32LE(body.length, 14);
    meta.writeUInt32LE(raw.length, 18);
    meta.writeUInt16LE(name.length, 22);
    const local = Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), meta, name, body]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(at, 10);
    index.push(Buffer.concat([Buffer.from("PK\x01\x02\x14\x00", "latin1"), meta, tail, name]));
    parts.push(local);
    at += local.length;
  }
  const dir = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", 0, "latin1");
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, end]);
}

/** The files inside, by name. Only the ones asked for are unpacked. */
function unzip(b: Buffer, want: (name: string) => boolean): Map<string, string> {
  const end = b.lastIndexOf(Buffer.from("PK\x05\x06", "latin1"));
  if (end < 0 || end + 22 > b.length) throw new XlsxError("That isn't an Excel file (.xlsx).");
  const count = b.readUInt16LE(end + 10);
  let at = b.readUInt32LE(end + 16);
  let left = UNPACKED_MAX;
  const out = new Map<string, string>();
  for (let i = 0; i < count; i++) {
    if (at + 46 > b.length || b.readUInt32LE(at) !== 0x02014b50) throw new XlsxError("That Excel file is damaged.");
    const method = b.readUInt16LE(at + 10);
    const size = b.readUInt32LE(at + 20);
    const nameLen = b.readUInt16LE(at + 28);
    const local = b.readUInt32LE(at + 42);
    const name = b.toString("utf8", at + 46, at + 46 + nameLen);
    at += 46 + nameLen + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
    if (!want(name)) continue;
    if (local + 30 > b.length) throw new XlsxError("That Excel file is damaged.");
    const from = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    const body = b.subarray(from, from + size);
    let raw: Buffer;
    try {
      raw = method === 0 ? body : inflateRawSync(body, { maxOutputLength: Math.max(1, left) });
    } catch {
      throw new XlsxError("That Excel file is damaged or too big.");
    }
    left -= raw.length;
    if (left <= 0) throw new XlsxError("That Excel file is too big.");
    out.set(name, raw.toString("utf8"));
  }
  return out;
}

/* ---------------- text in XML ---------------- */

const ENTITY: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

const escape = (s: string) =>
  s
    .replace(/\r\n?/g, "\n")
    // Characters XML can't hold.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, "")
    // Excel reads _x0041_ as a character code, so a real one is marked as text.
    .replace(/_(x[0-9a-f]{4}_)/gi, "_x005F_$1")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const unescape = (s: string) =>
  s
    .replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, hex, dec, name) => {
      if (name) return ENTITY[name] ?? m;
      const code = parseInt(hex ?? dec, hex ? 16 : 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/_x([0-9a-f]{4})_/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\r\n?/g, "\n");

/** All the text of a cell or a shared string, styled runs joined. Reading aids for Japanese are left out. */
const textOf = (xml: string) =>
  [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)].map((m) => unescape(m[1] ?? "")).join("");

const letter = (i: number): string => (i >= 26 ? letter(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));
const indexOf = (ref: string) => [...ref.replace(/\d+$/, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/* ---------------- the file ---------------- */

/** One sheet. The first row is the headings: bold, and they stay in view. */
export function writeXlsx(sheet: string, rows: string[][], widths: number[]): Buffer {
  const cell = (v: string, r: number, c: number) => `<c r="${letter(c)}${r + 1}" t="inlineStr" s="${r ? 0 : 1}"><is><t xml:space="preserve">${escape(v)}</t></is></c>`;
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const pkg = "http://schemas.openxmlformats.org/package/2006";
  const type = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  return zip([
    {
      name: "[Content_Types].xml",
      text: `${head}<Types xmlns="${pkg}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${type}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/></Types>`,
    },
    { name: "_rels/.rels", text: `${head}<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: "xl/workbook.xml", text: `${head}<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="${escape(sheet).slice(0, 31)}" sheetId="1" r:id="rId1"/></sheets></workbook>` },
    {
      name: "xl/_rels/workbook.xml.rels",
      text: `${head}<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    },
    {
      name: "xl/styles.xml",
      text: `${head}<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf fontId="0" numFmtId="49" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top"/></xf><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`,
    },
    {
      name: "xl/worksheets/sheet1.xml",
      text: `${head}<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${rows
        .map((r, n) => `<row r="${n + 1}" ht="${n ? 15 : 18}" customHeight="1">${r.map((v, c) => cell(v, n, c)).join("")}</row>`)
        .join("")}</sheetData></worksheet>`,
    },
  ]);
}

/** Every row of the sheet with this name, or of the first one, as text. Empty rows are left out. */
export function readXlsx(file: Buffer, sheet: string): string[][] {
  const files = unzip(file, (n) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(n));
  const book = files.get("xl/workbook.xml");
  if (!book) throw new XlsxError("That isn't an Excel file (.xlsx).");
  const attr = (tag: string, name: string) => unescape(new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1] ?? "");
  const sheets = (book.match(/<sheet\b[^>]*>/g) ?? []).map((t) => ({ name: attr(t, "name"), id: attr(t, "r:id") }));
  const pick = sheets.find((s) => s.name.trim().toLowerCase() === sheet.toLowerCase()) ?? sheets[0];
  const rels = files.get("xl/_rels/workbook.xml.rels")?.match(/<Relationship\b[^>]*>/g) ?? [];
  const target = rels.map((t) => ({ id: attr(t, "Id"), to: attr(t, "Target") })).find((r) => r.id === pick?.id)?.to.replace(/^\/?(xl\/)?/, "xl/");
  const xml = target ? files.get(target) : undefined;
  if (!xml) throw new XlsxError("There's no sheet to read in that file.");
  const shared = [...(files.get("xl/sharedStrings.xml") ?? "").matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => textOf(m[1] ?? ""));

  const out: string[][] = [];
  for (const row of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const cells: string[] = [];
    let next = 0;
    for (const c of (row[1] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attr(c[1], "r");
      const col = ref ? indexOf(ref) : next;
      next = col + 1;
      if (col < 0 || col > 200) continue;
      const t = attr(c[1], "t");
      const inside = c[2] ?? "";
      const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inside)?.[1] ?? "";
      cells[col] = t === "inlineStr" ? textOf(inside) : t === "s" ? (shared[Number(v)] ?? "") : t === "b" ? (v === "1" ? "TRUE" : "FALSE") : unescape(v);
    }
    const filled = Array.from(cells, (v) => v ?? "");
    if (filled.some((v) => v.trim())) out.push(filled);
  }
  return out;
}
