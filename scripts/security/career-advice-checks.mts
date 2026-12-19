// Career advice (/career-advice): who can change it, what goes live, where the
// button leads, and the Excel file that carries articles between sites. Adds two
// test articles to the local database and removes them again.
//
//   APP_URL=http://localhost:3000 node --env-file=.env.local
//       --require ./scripts/security/server-only-stub.cjs --import tsx
//       scripts/security/career-advice-checks.mts

import { readFileSync } from "node:fs";
import { inArray } from "drizzle-orm";
import { db } from "../../lib/db.ts";
import { careerArticles } from "../../db/schema.ts";
import { articleBox, homeArticles, pageTitle, readNext, type Article } from "../../lib/career-advice/model.ts";
import { articleSchema } from "../../lib/career-advice/schema.ts";
import { articlesToXlsx, planArticlesImport } from "../../lib/career-advice/excel.ts";
import { readXlsx, writeXlsx, XlsxError } from "../../lib/xlsx.ts";

const APP = process.env.APP_URL ?? "http://localhost:3000";
let failures = 0;
function check(id: string, name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${id.padEnd(4)} ${name}${detail ? `  (${detail})` : ""}`);
}

const article = (slug: string, x: Partial<Article> = {}): Article => ({
  id: slug,
  slug,
  title: `Title ${slug}`,
  summary: "A short summary",
  topic: "resume",
  target: "resume-checker",
  status: "published",
  searchTitle: "",
  searchDescription: "",
  contentHtml: `<p>About ${slug}</p>`,
  publishedAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  ...x,
});

/* ---- A: only admins ---- */
{
  const bodies = readFileSync("actions/admin-career-advice.ts", "utf8").split(/export async function /).slice(1);
  const open = bodies.filter((b) => !b.includes("await requireAdmin()")).map((b) => b.split("(")[0]);
  check("A1", "every action is admin only, export and import included", open.length === 0 && bodies.length >= 7, open.join(", ") || `${bodies.length} actions`);
}

/* ---- M: the rules ---- */
{
  const all = { resumeChecker: true, mockInterviews: true };
  const none = { resumeChecker: false, mockInterviews: false };
  check("M1", "the button leads where the article says", articleBox("resume-checker", all).href === "/resume-ats-checker" && articleBox("mock-interviews", all).href === "/ai-mock-interviews" && articleBox("job-tracker", none).href === "/job-tracker");
  check("M2", "a page that isn't open gives way to the job tracker", articleBox("resume-checker", none).href === "/job-tracker" && articleBox("mock-interviews", none).href === "/job-tracker");
  const list = [article("new-offer", { topic: "offers" }), article("me"), article("same-topic"), article("old", { topic: "applying" })];
  check("M3", "Read next is the same topic first, then the newest, never itself", readNext(list[1], list).map((a) => a.slug).join() === "same-topic,new-offer");
  check("M4", "the brand is left out of a search title that has no room for it", pageTitle(article("x", { title: "Short" }), "App") === "Short | App" && pageTitle(article("x", { searchTitle: "y".repeat(62) }), "App") === "y".repeat(62));
  const home = [article("i2", { topic: "interviews" }), article("i1", { topic: "interviews" }), article("a1", { topic: "applying" }), article("r2"), article("r1")];
  check(
    "M7",
    "Home shows the newest from each topic, and fills up with the newest when there are few topics",
    homeArticles(home).map((a) => a.slug).join() === "i2,a1,r2" && homeArticles(home.slice(0, 2)).map((a) => a.slug).join() === "i2,i1" && homeArticles([...home.slice(0, 2), home[3]]).map((a) => a.slug).join() === "i2,r2,i1",
  );
  const save = (x: object) => articleSchema.safeParse({ ...article("ok"), ...x }).success;
  check("M5", "an article with no text or no summary can be a draft but can't be published", save({}) && !save({ contentHtml: "<p> </p>" }) && !save({ summary: "" }) && save({ contentHtml: "", summary: "", status: "draft" }));
  check("M6", "a bad link, topic or button is refused", !save({ slug: "Bad Id!" }) && !save({ topic: "cats" }) && !save({ target: "https://evil.example" }));
}

/* ---- X: Excel ---- */
{
  const here = [article("one", { searchTitle: "Find one", topic: "applying", target: "job-tracker" }), article("two", { contentHtml: `<p>${"🎯a".repeat(25_000)}</p>` })];
  const kinds = (p: ReturnType<typeof planArticlesImport>) => p.preview.rows.map((r) => `${r.id}:${r.kind}`).join();
  const same = planArticlesImport(articlesToXlsx(here), here);
  check("X1", "exporting and importing in the same place changes nothing, long articles included", kinds(same) === "one:same,two:same" && same.changes.length === 0);
  const moved = planArticlesImport(articlesToXlsx([article("one", { searchTitle: "Find one", topic: "applying", target: "job-tracker", status: "draft" }), article("three")]), here);
  check("X2", "new and changed articles are told apart, and coming off the site is said", kinds(moved) === "one:changed,three:new" && /Comes off/.test(moved.preview.rows[0].notes.join()) && moved.preview.notInFile.join() === "Title two", moved.preview.rows.map((r) => r.notes.join()).join(" / "));
  check("X3", "the first published date travels with the article", moved.changes[1].publishedAt?.toISOString() === "2026-12-01T00:00:00.000Z");
  const evil = planArticlesImport(articlesToXlsx([article("evil", { contentHtml: '<p onclick="x()">Hi</p><script>alert(1)</script>' })]), here);
  check("X4", "scripts and event handlers in the file never get in", evil.changes[0].input.contentHtml === "<p>Hi</p>", evil.changes[0].input.contentHtml);
  const [head, row] = readXlsx(articlesToXlsx([article("four")]), "Articles");
  const said = ["URL id", "Title", "Topic", "Button leads to", "Status", "First published", "Content"].map((col) => {
    const bad = row.map((c, i) => (head[i] === col ? (col === "Content" || col === "Title" ? "" : "nonsense!") : c));
    const p = planArticlesImport(writeXlsx("Articles", [head, bad], [10]), here).preview;
    return p.ready ? "" : p.rows[0].notes[0];
  });
  check("X5", "a bad id, title, topic, button, status, date or empty text is named and stops the import", said.every(Boolean), said.join(" | "));
  let wrong = "";
  try {
    planArticlesImport(writeXlsx("Articles", [["URL id"], ["x"]], [10]), here);
  } catch (e) {
    wrong = e instanceof XlsxError ? e.message : "WRONG ERROR";
  }
  check("X6", "a file with the wrong columns says which are missing", /"Title"/.test(wrong));
}

/* ---- P: what the public can see ---- */
const DRAFT = "check-draft-article";
const LIVE = "check-live-article";
const clean = () => db.delete(careerArticles).where(inArray(careerArticles.slug, [DRAFT, LIVE]));
try {
  await clean();
  const base = { summary: "Only for a check", topic: "offers" as const, target: "job-tracker" as const, contentHtml: '<p>Hello</p><script>window.bad=1</script><img src="x" onerror="bad()">' };
  await db.insert(careerArticles).values([
    { ...base, slug: DRAFT, title: "Check draft article", status: "draft" },
    { ...base, slug: LIVE, title: "Check live article", status: "published", publishedAt: new Date() },
  ]);
  const get = async (path: string) => {
    const r = await fetch(`${APP}${path}`);
    return { status: r.status, body: await r.text() };
  };
  const [draft, live, index, map, xml, llms] = await Promise.all([get(`/career-advice/${DRAFT}`), get(`/career-advice/${LIVE}`), get("/career-advice"), get("/site-map"), get("/sitemap.xml"), get("/llms.txt")]);
  check("P1", "a draft is page not found, and no list mentions it", draft.status === 404 && [index, map, xml, llms].every((p) => p.status === 200 && !p.body.includes(DRAFT)), `${draft.status}`);
  check("P2", "a published one opens signed out and is in every list", live.status === 200 && [index, map, xml, llms].every((p) => p.body.includes(LIVE)), `${live.status}`);
  check("P3", "a script in the database still never reaches the page", !/window\.bad|onerror="bad/.test(live.body));
  const admin = await fetch(`${APP}/jmp-admin/career-advice`, { redirect: "manual" });
  check("P4", "the admin page doesn't open signed out", admin.status !== 200 || !(await admin.text()).includes("Check draft article"), `${admin.status}`);
} finally {
  await clean();
}
const left = await db.select({ id: careerArticles.id }).from(careerArticles).where(inArray(careerArticles.slug, [DRAFT, LIVE]));
check("P5", "the test articles are gone again", left.length === 0);

console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
