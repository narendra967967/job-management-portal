// Popup checks (docs/popups/plan.md): no code gets through in what an admin
// pastes, the ready-made pieces are filled in safely, the summary sentence says
// what the rules do, and a popup that can't work can't go live. Pure logic for
// now: no database, no site. Steps 3 and 4 add theirs here.
//
//   node --import tsx scripts/security/popups-checks.mts

import { cleanBody, cleanCss, cleanOwn, hasScript } from "../../lib/popups/clean.ts";
import { contrast, forPhone, hardToRead, layoutOf, type CodeInfo, type Popup } from "../../lib/popups/model.ts";
import { LINK_PAGES, POPUP_PAGES } from "../../lib/popups/pages.ts";
import { countdownText, fillPieces, fillText, type PieceData } from "../../lib/popups/pieces.ts";
import { PRESETS } from "../../lib/popups/presets.ts";
import { DEFAULT_RULES, describe, fromIndiaInput, isLink, problems, toIndiaInput, type Condition, type ConditionKey, type RuleNames } from "../../lib/popups/rules.ts";

let failures = 0;
function check(id: string, name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${id.padEnd(4)} ${name}${detail ? `  (${detail})` : ""}`);
}

/* ---- nothing runs ---- */
const ATTACKS = [
  `<script>alert(1)</script>`,
  `<SCRIPT SRC=//evil.example/x.js></SCRIPT>`,
  `<img src=x onerror=alert(1)>`,
  `<a href="javascript:alert(1)">x</a>`,
  `<a href=" java\tscript:alert(1)">x</a>`,
  `<a href="data:text/html,<script>alert(1)</script>">x</a>`,
  `<svg><script>alert(1)</script></svg>`,
  `<svg onload=alert(1)><a xlink:href="javascript:alert(1)"><text>x</text></a></svg>`,
  `<iframe srcdoc="<script>alert(1)</script>"></iframe>`,
  `<object data="x"></object><embed src="x">`,
  `<form action="https://evil.example"><input name=password><button>Go</button></form>`,
  `<meta http-equiv="refresh" content="0;url=https://evil.example"><base href="https://evil.example/">`,
  `<link rel=stylesheet href="https://evil.example/x.css">`,
  `<math><mtext><img src=x onerror=alert(1)></mtext></math>`,
  `<style></style><img src=x onerror=alert(1)></style>`,
  `<div style="x" onclick="alert(1)" onpointerenter=alert(1)>x</div>`,
];
const BAD = /<script|<iframe|<object|<embed|<form|<input|<meta|<base|<link|\son[a-z]+\s*=|javascript:|java\s+script:|data:text/i;
for (const [id, name, clean] of [
  ["N1", "the editor's text", cleanBody],
  ["N2", "someone's own HTML", cleanOwn],
] as const) {
  const through = ATTACKS.filter((a) => BAD.test(clean(a)));
  check(id, `no code, frames, forms or redirects get through in ${name}`, through.length === 0, through.length ? `let through: ${through.join(" , ")}` : `${ATTACKS.length} tried`);
}
const CSS_OUT = ["</style><img src=x onerror=alert(1)>", "</sty</style>le>", "</sty<style></style>le>", "a{}<!--</style>-->", "</STYLE ><script>alert(1)</script>"].map((x) => cleanCss(x));
check("N3", "CSS can't leave its style tag, however it's split up", CSS_OUT.every((x) => !x.includes("<")), CSS_OUT.join(" | "));
check("N7", "ordinary CSS is untouched", cleanCss("<style>.a > .b { color: red; content: '\\201C'; }</style>") === ".a > .b { color: red; content: '\\201C'; }");
check("N4", "the editor notices pasted JavaScript, and not ordinary words", hasScript("<script>") && hasScript(`<b onclick="x">`) && hasScript(`<a href="javascript:x">`) && !hasScript("<p>Ask about your onboarding = day one</p>"));
const design = cleanOwn(`<!doctype html><html><head><title>Not shown</title><style>.a{color:red}</style></head><body><div class="a" id="b" style="padding:4px"><h1>Hi</h1><a href="#main">Go</a><a href="https://x.example">Out</a><svg viewBox="0 0 2 2"><path d="M0 0"/></svg></div></body></html>`);
check("N5", "a real pasted design keeps its styles, shapes and links", /<style>\.a\{color:red\}<\/style>/.test(design) && /class="a"/.test(design) && /viewBox/.test(design) && /href="#main"/.test(design) && !/Not shown/.test(design), design.slice(0, 90));
check("N6", "links out open a new tab safely; links in our site don't", /href="https:\/\/x\.example"[^>]*target="_blank"[^>]*noopener/.test(design) && !/target/.test(cleanBody(`<a href="/pricing" target="_blank">x</a>`)));

/* ---- the pieces ---- */
const data: PieceData = { firstName: `<img src=x onerror=alert(1)>`, planName: "Pro & co", code: "NEWYEAR20", endsAt: "2026-12-31T18:29:00.000Z" };
const filled = fillPieces(`<p>Hi {{first_name}} on {{plan_name}}: {{code}} {{countdown}}</p><a href="/pricing?code={{code}}">x</a>`, data);
check("C1", "a name with HTML in it stays text", !/<img/i.test(filled) && filled.includes("&lt;img"));
check("C2", "the code gets a Copy button, and goes into a link as plain words", /data-popup-copy/.test(filled) && filled.includes(`href="/pricing?code=NEWYEAR20"`));
check("C3", "someone who isn't logged in reads normally", fillText("Hi {{first_name}}, about {{plan_name}}", { firstName: null, planName: null, code: "", endsAt: null }) === "Hi there, about your plan");
const at = Date.parse("2026-12-29T16:16:51.000Z");
check("C4", "the countdown counts, and stops at zero", countdownText(data.endsAt!, at) === "2d 02h 12m 09s" && countdownText(data.endsAt!, at + 10 ** 10) === "0m 00s" && countdownText(data.endsAt!, Date.parse(data.endsAt!) - 65_000) === "1m 05s", countdownText(data.endsAt!, at));

/* ---- the sentence ---- */
const code = (endsAt: string | null): CodeInfo => ({ status: "active", startsAt: null, endsAt, about: "20% off" });
const NAMES: RuleNames = { plans: { pro: "Pro" }, codes: { NEWYEAR20: code("2026-12-31T18:29:00.000Z"), ALWAYS: code(null), OLD: code("2026-01-01T00:00:00.000Z"), USED: { ...code(null), status: "used_up" }, PAUSED: { ...code(null), status: "paused" }, LATER: { ...code(null), status: "scheduled", startsAt: "2027-01-05T00:00:00.000Z" } } };
const NOW = Date.parse("2026-12-20T06:00:00.000Z");
const is = (key: ConditionKey, not = false, value = "", n = 30): Condition => ({ id: key, key, not, value, n });
const popup = (over: Partial<Popup> = {}, rules: Record<string, unknown> = {}): Popup => {
  const base = structuredClone(DEFAULT_RULES) as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(rules)) base[k] = Array.isArray(v) ? v : { ...(base[k] as object), ...(v as object) };
  return { id: "x", name: "x", status: "draft", held: "", final: false, area: "public", priority: 1, startsAt: null, endsAt: null, code: "", shown: 0, clicked: 0, design: PRESETS[0].design, content: { ...PRESETS[0].content, body: "<p>Words</p>" }, ...over, rules: base as unknown as Popup["rules"] };
};
const says = (id: string, name: string, p: Popup, want: string) => check(id, name, describe(p, NAMES) === want, describe(p, NAMES));
says("S1", "the starting rules", popup(), "Shows on every public page to everyone, 5 seconds after the page opens, once every 7 days. It stops for anyone who clicks it.");
says(
  "S2",
  "the example from the plan",
  popup({ endsAt: "2026-12-31T18:29:00.000Z" }, { pages: { mode: "some", list: ["/pricing"] }, groups: [[is("login", true)]], open: { seconds: 10 }, often: { stopAfterClick: false } }),
  "Shows on Pricing to people who aren't logged in, 10 seconds after the page opens, once every 7 days, until December 31, 2026.",
);
says(
  "S3",
  "groups, not, hours and a code",
  popup({ area: "dashboard", code: "NEWYEAR20", startsAt: "2026-12-24T18:30:00.000Z" }, { pages: { except: ["/settings"] }, groups: [[is("plan", false, "pro"), is("planEnds", false, "", 1)], [is("age", true, "", 60)]], open: { kind: "scroll", percent: 40 }, often: { kind: "visit", max: 3, stopAfterClick: false }, hours: { days: [5, 1, 2, 3, 4], from: "09:00", to: "18:30" } }),
  "Shows on every dashboard page, except Settings, to people who are on Pro and have a plan ending within 1 day, or who joined more than 60 days ago, after they scroll 40% of the page, once per visit, up to 3 times in all, on weekdays, between 9:00 AM and 6:30 PM, from December 25, 2026. It ends with the code NEWYEAR20.",
);
says("S4", "on a click, how often doesn't apply", popup({}, { open: { kind: "click" }, often: { max: 5 } }), "Shows on every public page to everyone, when they click its link.");
says("S5", "pages outside the chosen part of the site aren't claimed", popup({ area: "public" }, { pages: { mode: "some", list: ["/leads", "/pricing"], contains: ["salary"] }, often: { kind: "once" } }), "Shows on Pricing and pages with “salary” in the address to everyone, 5 seconds after the page opens, only once.");

/* ---- what stops it going live ---- */
const texts = (p: Popup) => problems(p, NAMES, NOW).map((x) => x.text);
const body = (c: Partial<Popup["content"]>) => ({ content: { ...PRESETS[0].content, ...c } });
check("P1", "every ready-made design can go live as it is", PRESETS.every((x) => texts(popup({ design: x.design, content: x.content, code: "ALWAYS" })).length === 0));
const cases: [string, Popup, RegExp][] = [
  ["nothing written", popup(body({ heading: " ", body: "<p><br></p>" })), /what the popup says/],
  ["a main button with nowhere to go", popup(body({ button: { label: "Go", action: "open", href: "" } })), /main button needs a page/],
  ["a main button with a dangerous address", popup(body({ button: { label: "Go", action: "open", href: "javascript:alert(1)" } })), /main button needs a page/],
  ["an address that leaves our site by stealth", popup(body({ button: { label: "Go", action: "open", href: "//evil.example" } })), /main button needs a page/],
  ["a code piece with no code", popup(body({ body: "<p>{{code}}</p>" })), /choose one/],
  ["a countdown to nothing", popup({ ...body({ body: "<p>{{countdown}}</p>" }), code: "ALWAYS" }), /countdown needs an end/],
  ["a code that has ended", popup({ code: "OLD" }), /code has ended/],
  ["a code that's used up", popup({ code: "USED" }), /used up/],
  ["a code that's paused", popup({ code: "PAUSED" }), /is paused/],
  ["a code that no longer exists", popup({ code: "GONE" }), /no longer exists/],
  ["a code that hasn't started", popup({ code: "LATER" }), /starts on January 5, 2027/],
  ["no page chosen", popup({}, { pages: { mode: "some" } }), /at least one page/],
  ["only pages from the other part of the site", popup({}, { pages: { mode: "some", list: ["/leads"] } }), /at least one page/],
  ["the dashboard for people who aren't logged in", popup({ area: "dashboard" }, { groups: [[is("login", true)]] }), /Nobody can match/],
  ["an account rule for people who aren't logged in", popup({}, { groups: [[is("login", true), is("paid")]] }), /Nobody can match/],
  ["leaving, on phones only", popup({}, { groups: [[is("device", false, "phone")]], open: { kind: "exit" } }), /only on computers/],
  ["an end before its start", popup({ startsAt: "2026-12-30T00:00:00.000Z", endsAt: "2026-12-29T00:00:00.000Z" }), /after the start/],
  ["an end in the past", popup({ endsAt: "2026-12-01T00:00:00.000Z" }), /has passed/],
  ["one time without the other", popup({}, { hours: { from: "09:00" } }), /both times/],
  ["an empty campaign", popup({}, { groups: [[is("campaign")]] }), /Fill in/],
  ["a plan that no longer exists", popup({}, { groups: [[is("plan", false, "gone")]] }), /Choose a plan/],
];
for (const [i, [name, p, want]] of cases.entries()) check(`P${i + 2}`, `stopped: ${name}`, texts(p).some((t) => want.test(t)), texts(p).join(" | "));
check("P89", "every page on the button's list works, and is there once", LINK_PAGES.every((x) => isLink(x.path)) && new Set(LINK_PAGES.map((x) => x.path)).size === LINK_PAGES.length && POPUP_PAGES.every((x) => LINK_PAGES.includes(x)), `${LINK_PAGES.length} pages`);
check("P88", "a popup that waits for its code's start is fine", texts(popup({ code: "LATER", startsAt: "2027-01-05T00:00:00.000Z" })).length === 0);
check("P90", "one group that can match is enough", texts(popup({}, { groups: [[is("login", true), is("paid")], [is("paid", true)]] })).length === 0);
check("P91", "a countdown to its code's end is fine", texts(popup({ ...body({ body: "<p>{{countdown}}</p>" }), code: "NEWYEAR20" })).length === 0);

/* ---- dates and design ---- */
check("D1", "dates are typed and kept in India time", fromIndiaInput("2026-12-31T23:59") === "2026-12-31T18:29:00.000Z" && toIndiaInput("2026-12-31T18:29:00.000Z") === "2026-12-31T23:59" && fromIndiaInput("nonsense") === null);
check("D2", "every ready-made design can be read", PRESETS.every((p) => hardToRead(p.design).length === 0), PRESETS.filter((p) => hardToRead(p.design).length).map((p) => `${p.name}: ${hardToRead(p.design)}`).join(", "));
check("D3", "contrast matches the standard's own examples", Math.abs(contrast("#000000", "#ffffff") - 21) < 0.01 && Math.abs(contrast("#777777", "#ffffff") - 4.48) < 0.01);
check("D4", "phones never get a side-by-side picture", PRESETS.every((p) => !["image-left", "image-right"].includes(layoutOf(forPhone(p.design)))));

console.log(failures ? `\n${failures} check(s) failed` : "\nAll popup checks passed");
process.exit(failures ? 1 : 0);
