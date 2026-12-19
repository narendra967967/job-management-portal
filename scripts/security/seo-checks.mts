// What search engines and shared links get from every page in the sitemap: a
// title and description that fit, one main heading, the right canonical address
// and the page's own picture (app/share-image). Reads pages only.
//
//   APP_URL=http://localhost:3000 node --import tsx scripts/security/seo-checks.mts

const APP = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
let failures = 0;
function check(id: string, name: string, bad: string[], detail = "") {
  if (bad.length) failures++;
  console.log(`${bad.length ? "FAIL" : "PASS"}  ${id.padEnd(4)} ${name}${bad.length ? `  (${bad.slice(0, 6).join("; ")}${bad.length > 6 ? "; …" : ""})` : detail ? `  (${detail})` : ""}`);
}
const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const meta = (html: string, key: string) => decode(html.match(new RegExp(`<meta (?:name|property)="${key}" content="([^"]*)"`))?.[1] ?? "");
const pathOf = (url: string) => new URL(url, APP).pathname;

const xml = await fetch(`${APP}/sitemap.xml`).then((r) => r.text());
const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => pathOf(m[1]));

const pages: { path: string; status: number; html: string }[] = [];
for (const path of paths) {
  const r = await fetch(APP + path, { redirect: "manual" });
  pages.push({ path, status: r.status, html: await r.text() });
}
const failing = (test: (p: (typeof pages)[number]) => string | false) => pages.flatMap((p) => { const why = test(p); return why ? [`${p.path}: ${why}`] : []; });
const title = (html: string) => decode(html.match(/<title>([^<]*)<\/title>/)?.[1] ?? "");

check("S1", "every page in the sitemap opens", paths.length < 15 ? [`only ${paths.length} pages`] : failing((p) => p.status !== 200 && `${p.status}`), `${paths.length} pages`);
check("S2", "titles fit in search results", failing((p) => { const n = title(p.html).length; return (n < 5 || n > 70) && `${n} characters`; }));
check("S3", "descriptions are long enough to help and short enough to fit", failing((p) => { const n = meta(p.html, "description").length; return (n < 60 || n > 170) && `${n} characters`; }));
const twice = (of: (html: string) => string) => pages.filter((p, i) => pages.findIndex((q) => of(q.html) === of(p.html)) !== i).map((p) => p.path);
check("S4", "no two pages share a title or a description", [...twice(title), ...twice((h) => meta(h, "description"))]);
check("S5", "each page has one main heading and names its own address", failing((p) => {
  const h1 = p.html.match(/<h1\b/g)?.length ?? 0;
  const canonical = p.html.match(/<link rel="canonical" href="([^"]*)"/)?.[1];
  return h1 !== 1 ? `${h1} main headings` : !canonical || pathOf(canonical) !== p.path ? `canonical ${canonical}` : false;
}));

const pictures: string[] = [];
for (const p of pages) {
  const url = meta(p.html, "og:image");
  if (!url || pathOf(url) !== `/share-image${p.path === "/" ? "/home" : p.path}` || meta(p.html, "twitter:image") !== url) {
    pictures.push(`${p.path}: ${url || "no picture"}`);
    continue;
  }
  const r = await fetch(APP + pathOf(url));
  await r.arrayBuffer();
  if (r.status !== 200 || r.headers.get("content-type") !== "image/png") pictures.push(`${p.path}: ${r.status}`);
}
check("S6", "every page has its own picture for shared links, and it opens", pictures);

const refused: string[] = [];
for (const path of ["nope", "help/ai-no-such-guide", "career-advice/nope", "jmp-admin", "career-advice/a/b", "__proto__", "constructor"]) {
  const r = await fetch(`${APP}/share-image/${path}`);
  if (r.status !== 404) refused.push(`${path}: ${r.status}`);
}
check("S7", "there's no picture for a page that doesn't exist, so nobody can make one with their own text", refused);

console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
