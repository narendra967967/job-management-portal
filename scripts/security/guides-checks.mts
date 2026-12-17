// How-to guides in Excel: exporting them and importing them somewhere else
// (lib/xlsx.ts, lib/guides-excel.ts, actions/admin-guides.ts). Reads the local
// guides and changes nothing: an import is only ever planned here.
//
//   node --env-file=.env.local --require ./scripts/security/server-only-stub.cjs
//       --import tsx scripts/security/guides-checks.mts

import { deflateRawSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { guidesToXlsx, planImport } from "../../lib/guides-excel.ts";
import type { GuideTopic } from "../../lib/guides-model.ts";
import { readXlsx, writeXlsx, XlsxError } from "../../lib/xlsx.ts";

let failures = 0;
function check(id: string, name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${id.padEnd(4)} ${name}${detail ? `  (${detail})` : ""}`);
}
const refuses = (f: () => unknown) => {
  try {
    f();
    return "";
  } catch (e) {
    return e instanceof XlsxError ? e.message : `WRONG ERROR ${e}`;
  }
};

/* ---- A: only admins ---- */
{
  const src = readFileSync("actions/admin-guides.ts", "utf8");
  const bodies = src.split(/export async function /).slice(1);
  const open = bodies.filter((b) => !b.includes("await requireAdmin()")).map((b) => b.split("(")[0]);
  check("A1", "every guide action is admin only, export and import included", open.length === 0 && bodies.some((b) => b.startsWith("importGuidesAction")) && bodies.some((b) => b.startsWith("exportGuidesAction")), open.join(", ") || `${bodies.length} actions`);
}

/* ---- X: the Excel file ---- */
{
  const rows = [
    ["A", "B"],
    ['<p class="x">Tom & "Jerry" it\'s</p>', "₹1,00,000 · résumé · 日本 · 🎯"],
    ["  spaces kept  \nnew line", "=1+1"],
    ["_x0041_ stays", ""],
  ];
  const back = readXlsx(writeXlsx("Guides", rows, [10, 10]), "Guides");
  check("X1", "tags, quotes, symbols, spaces, lines and formulas come back as the same text", JSON.stringify(back) === JSON.stringify(rows));

  check("X2", "a file that isn't Excel is refused in plain words", /isn't an Excel file/.test(refuses(() => readXlsx(Buffer.from("hello, not a zip"), "Guides"))));
  const good = writeXlsx("Guides", rows, [10, 10]);
  check("X3", "a cut-off file is refused", refuses(() => readXlsx(good.subarray(0, good.length - 40), "Guides")) !== "" && !refuses(() => readXlsx(good.subarray(0, good.length - 40), "Guides")).startsWith("WRONG"));

  // A workbook whose sheet unpacks to 60 MB.
  const name = Buffer.from("xl/workbook.xml");
  const body = deflateRawSync(Buffer.alloc(60 * 1024 * 1024, 32));
  const local = Buffer.alloc(30);
  local.write("PK\x03\x04", 0, "latin1");
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(body.length, 18);
  local.writeUInt16LE(name.length, 26);
  const dir = Buffer.alloc(46);
  dir.write("PK\x01\x02", 0, "latin1");
  dir.writeUInt16LE(8, 10);
  dir.writeUInt32LE(body.length, 20);
  dir.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", 0, "latin1");
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(30 + name.length + body.length, 16);
  const bomb = Buffer.concat([local, name, body, dir, name, end]);
  check("X4", "a small file that unpacks into a huge one is stopped", /too big/.test(refuses(() => readXlsx(bomb, "Guides"))), `${Math.round(bomb.length / 1024)} KB file`);
}

/* ---- G: guides ---- */
{
  const guide = (slug: string, x: Partial<GuideTopic> = {}): GuideTopic => ({ id: slug, slug, title: `Title ${slug}`, summary: "Short", icon: "rocket", sortOrder: 10, status: "active", inProgress: false, isPublic: false, contentHtml: `<p>About ${slug}</p>`, updatedAt: new Date().toISOString(), ...x });
  const long = guide("long", { contentHtml: `<p>${"🎯a".repeat(25_000)}</p>` });
  const here = [guide("one"), guide("two"), long];
  const kinds = (p: ReturnType<typeof planImport>) => p.preview.rows.map((r) => `${r.id}:${r.kind}`).join();

  const same = planImport(guidesToXlsx(here), here);
  check("G1", "exporting and importing in the same place changes nothing, long guides included", kinds(same) === "one:same,two:same,long:same" && same.changes.length === 0 && !same.preview.orderChanges);
  const widths = readXlsx(guidesToXlsx(here), "Guides");
  check("G2", "no cell is longer than Excel allows, and long guides go on in the next column", widths[0].includes("Content 3") && widths.flat().every((c) => c.length <= 32_767), widths[0].join(", "));

  const moved = planImport(guidesToXlsx([guide("two", { title: "New name", status: "inactive" }), guide("three"), here[0], long]), here);
  check("G3", "new, changed and unchanged guides are told apart, with what changes", kinds(moved) === "two:changed,three:new,one:same,long:same" && /New title/.test(moved.preview.rows[0].notes.join()) && /hidden from users/.test(moved.preview.rows[0].notes.join()));
  check("G4", "a file with every guide sets the order", moved.preview.orderChanges && moved.order.join() === "two,three,one,long");
  const some = planImport(guidesToXlsx([guide("three"), guide("two", { title: "X" })]), here);
  check("G5", "a file with only some leaves the rest and their order alone", some.order.join() === "one,two,long,three" && !some.preview.orderChanges && some.preview.notInFile.join() === "Title one,Title long" && some.changes.every((c) => c.id !== "one" && c.id !== "long"));

  const bad = planImport(guidesToXlsx([guide("evil", { contentHtml: '<p onclick="x()">Hi</p><script>alert(1)</script><img src="javascript:x">' })]), here);
  check("G6", "scripts and event handlers in the file never get in", bad.changes[0].input.contentHtml.startsWith("<p>Hi</p>") && !/script|onclick|javascript/i.test(bad.changes[0].input.contentHtml), bad.changes[0].input.contentHtml);

  const sheet = (edit: (r: string[]) => string[]) => {
    const [head, ...rest] = readXlsx(guidesToXlsx([guide("four")]), "Guides");
    return writeXlsx("Guides", [head, ...rest.map(edit)], [10]);
  };
  const problem = (edit: (r: string[]) => string[]) => {
    const p = planImport(sheet(edit), here);
    return p.preview.ready || p.changes.length ? "" : p.preview.rows[0].notes[0];
  };
  const set = (i: number, v: string) => (r: string[]) => r.map((c, n) => (n === i ? v : c));
  // Columns: URL id, Title, Summary, Icon, Status, In progress, Public, Content.
  const said = [problem(set(0, "Bad Id!")), problem(set(1, "")), problem(set(3, "banana")), problem(set(4, "Live")), problem(set(5, "maybe")), problem(set(6, "maybe")), problem(set(7, ""))];
  check("G7", "a bad id, title, icon, status, progress, public or empty content is named and nothing can be imported", said.every(Boolean), said.join(" | "));

  // The public-site switch (December 18, 2026) travels in the file, and an older
  // file without the column leaves each guide's setting as it is.
  const shown = guide("one", { isPublic: true });
  const pubBack = planImport(guidesToXlsx([{ ...shown, isPublic: false }]), [shown]);
  const [oldHead, ...oldRows] = readXlsx(guidesToXlsx([guide("one")]), "Guides");
  const drop = oldHead.indexOf("Public");
  const oldFile = writeXlsx("Guides", [oldHead.filter((_, i) => i !== drop), ...oldRows.map((r) => r.filter((_, i) => i !== drop))], [10]);
  const oldPlan = planImport(oldFile, [shown]);
  check(
    "G11",
    "the public switch is exported and imported, and an older file without it changes nothing",
    drop >= 0 && /public site/.test(pubBack.preview.rows[0].notes.join()) && pubBack.changes[0]?.input.isPublic === false && oldPlan.preview.rows[0].kind === "same" && oldPlan.changes.length === 0,
    `${pubBack.preview.rows[0].notes.join()} / ${oldPlan.preview.rows[0].kind}`,
  );
  const twice = planImport(guidesToXlsx([guide("five"), guide("five")]), here);
  check("G8", "the same guide twice in a file is a problem", !twice.preview.ready && /twice/.test(twice.preview.rows[1].notes[0]));
  check("G9", "a file with the wrong columns says which are missing", /"Title"/.test(refuses(() => planImport(writeXlsx("Guides", [["URL id"], ["x"]], [10]), here))));
  const pictures = planImport(guidesToXlsx([guide("six", { contentHtml: '<img src="/guides/no-such-picture.webp"><img src="/guides/leads-card.webp">' })]), here).preview.rows[0].warning ?? "";
  check("G10", "a picture this server doesn't have is pointed out before importing", /no-such-picture/.test(pictures) && !/leads-card/.test(pictures), pictures.slice(0, 70));
}

console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
