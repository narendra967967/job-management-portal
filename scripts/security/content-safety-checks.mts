// Phase 2, S3 + S14 (security roadmap): plan descriptions are cleaned before
// they're shown as HTML, and résumé uploads must really be the format their
// name says, with the file type always set by the server.
//
//   node --require ./scripts/security/server-only-stub.cjs --import tsx scripts/security/content-safety-checks.mts
//
// No database, no app server, no network.

import { readFileSync } from "node:fs";
import PDFDocument from "pdfkit";

let failures = 0;
function check(id: string, name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${id.padEnd(4)} ${name}${detail ? `  (${detail})` : ""}`);
}

async function realPdf(): Promise<Buffer> {
  const doc = new PDFDocument();
  const parts: Buffer[] = [];
  doc.on("data", (c: Buffer) => parts.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(parts))));
  doc.text("Résumé");
  doc.end();
  return done;
}

async function main() {
  const { resumeBytesMatch, resumeMime } = await import("../../lib/resume-file.ts");
  const pdf = await realPdf();
  const html = Buffer.from("<html><script>alert(1)</script></html>");
  // A minimal ZIP local-file header for a Word part; enough for the signature check.
  const docx = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(26), Buffer.from("word/document.xml")]);
  const otherZip = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(26), Buffer.from("payload/evil.html")]);

  check("R1", "a real PDF is accepted as .pdf", resumeBytesMatch("pdf", pdf));
  check("R2", "a web page named .pdf is refused", !resumeBytesMatch("pdf", html));
  check("R3", "a Word file is accepted as .docx", resumeBytesMatch("docx", docx));
  check("R4", "a ZIP that isn't a Word file is refused as .docx", !resumeBytesMatch("docx", otherZip));
  check("R5", "a PDF named .docx and a web page named .docx are refused", !resumeBytesMatch("docx", pdf) && !resumeBytesMatch("docx", html));
  check("R6", "anything else is refused", !resumeBytesMatch("html", html) && !resumeBytesMatch("exe", pdf));
  check(
    "R7",
    "the file type comes from the format, never the browser",
    resumeMime("pdf") === "application/pdf" && resumeMime("docx").includes("wordprocessingml") && resumeMime("html") === "application/octet-stream",
  );

  const settings = readFileSync("actions/settings.ts", "utf8");
  const upload = settings.split("export async function uploadResumeAction")[1]?.split("\nexport ")[0] ?? "";
  const download = settings.split("export async function getResumeFileAction")[1]?.split("\nexport ")[0] ?? "";
  check(
    "R8",
    "upload checks the bytes before storing, and sets the type itself",
    upload.indexOf("resumeBytesMatch(") > -1 && upload.indexOf("resumeBytesMatch(") < upload.indexOf("storeResumeFile(") && /contentType = resumeMime\(ext\)/.test(upload) && !/file\.type/.test(upload),
  );
  check("R9", "download hands back the type from the stored format, also for older files", /contentType: resumeMime\(meta\.fileType\)/.test(download));

  const { sanitizeRichText } = await import("../../lib/sanitize.ts");
  const dirty = '<p onclick="x()">Hi <b>there</b><img src=x onerror="alert(1)"><script>alert(2)</script><a href="javascript:alert(3)">link</a></p>';
  const clean = sanitizeRichText(dirty);
  check("P1", "a plan description keeps bold and paragraphs but loses scripts, images, links and attributes", clean === "<p>Hi <b>there</b>link</p>", clean);
  const plansAction = readFileSync("actions/admin-plans.ts", "utf8");
  const plansData = readFileSync("lib/admin/plans-data.ts", "utf8");
  check(
    "P2",
    "plan descriptions are cleaned on save and again when read",
    /description: sanitizeRichText\(v\.description/.test(plansAction) && /description: sanitizeRichText\(r\.description/.test(plansData),
  );

  // Pentest round 1, L3: a tag left open at the end used to survive, and the ">" of the
  // ticket email's </div> finished it. Now no "<" is left except the allowed tags' own.
  const open = [
    "<img src=x onerror=alert(1)",
    "<p>ok</p><svg onload=alert(1)",
    '<a href="javascript:alert(1)"',
    "<scr<script>ipt>alert(1)",
    "<!-- left open",
    "<<img src=x onerror=alert(1)>>",
    "<b>bold</b><iframe src=//evil.example",
  ];
  const tagOnly = /<(?!\/?(?:p|div|br|b|strong|i|em|u|ul|ol|li)>)/;
  const stray = open.map((x) => sanitizeRichText(x)).filter((x) => tagOnly.test(x) || tagOnly.test(`<div>${x}</div>`));
  check("P3", "an unclosed tag can't survive cleaning, even with a closing tag after it", stray.length === 0, stray.join(" | ").slice(0, 160));
  check("P4", "what was written still reads the same", sanitizeRichText("<p>1 &lt; 2 and <b>bold</b><br></p>") === "<p>1 &lt; 2 and <b>bold</b><br></p>" && sanitizeRichText("a < b") === "a &lt; b");
  const support = readFileSync("actions/support.ts", "utf8");
  check("P5", "the ticket email only ever gets the cleaned text", /const safeHtml = sanitizeRichText\(v\.message\)/.test(support) && /\$\{safeHtml\}<\/div>/.test(support));

  // Pentest round 1, L2: every spreadsheet export neutralises formulas.
  const csv = await import("../../lib/csv.ts");
  const csvCell = (csv as Record<string, unknown>).csvCell as undefined | ((v: unknown) => string);
  const tests: [unknown, string][] = [
    ['=HYPERLINK("https://evil.example","Open")', `"'=HYPERLINK(""https://evil.example"",""Open"")"`],
    ["+91 98765", "'+91 98765"],
    ["-cmd", "'-cmd"],
    ["@SUM(A1)", "'@SUM(A1)"],
    ["\t=1+1", "'\t=1+1"],
    [-12.5, "-12.5"],
    ["-40", "-40"],
    ["Ann, Lee", '"Ann, Lee"'],
    [null, ""],
  ];
  const wrong = csvCell ? tests.filter(([v, want]) => csvCell(v) !== want).map(([v]) => String(v)) : ["no csvCell in lib/csv.ts"];
  check("C1", "a cell that starts like a formula gets an apostrophe; numbers and plain text stay as they are", wrong.length === 0, wrong.join(" | "));
  const { readdirSync, statSync } = await import("node:fs");
  const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(`${d}/${n}`).isDirectory() ? walk(`${d}/${n}`) : /\.(ts|tsx)$/.test(n) ? [`${d}/${n}`] : []));
  const own = ["app", "components", "actions", "lib"].flatMap(walk).filter((f) => f !== "lib/csv.ts" && /(function csvCell|const csvCell)\b/.test(readFileSync(f, "utf8")));
  check("C2", "no export writes CSV cells with a helper of its own", own.length === 0, own.join(", "));
}

main()
  .catch((err) => {
    console.error(err);
    failures++;
  })
  .finally(() => {
    console.log(failures ? `\n${failures} check(s) failed` : "\nAll content safety checks passed");
    process.exit(failures ? 1 : 0);
  });
