#!/usr/bin/env node
// One command before every prod release (security roadmap R1):
//
//   npm run check:release
//
// Runs, one after another (several checks change and restore settings, so
// never in parallel):
//   1. type-check, 2. lint, 3. npm audit of production packages (fails on
//   high or critical), 4. every check script in scripts/security that can run
//   against the local dev server and database.
// Start the dev server first (npm run dev); without it the app checks are
// skipped and the run fails, so a release can't slip through half-checked.
// Prints a summary and exits 1 if anything failed.
//
// Not run here, because they need a different setup (see each file's header):
//   forwarding-checks (the app and mail-in containers),
//   payments-checks (a production build: next build, then next start).

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const APP = process.env.APP_URL ?? "http://localhost:3000";
const STUB = "./scripts/security/server-only-stub.cjs";

// Order matters a little: quick, read-only ones first.
const APP_CHECKS = [
  "content-safety-checks",
  "plan-credit-checks",
  "guides-checks",
  "career-advice-checks",
  "seo-checks",
  "kb-checks",
  "page-secret-checks",
  "sign-in-checks",
  "limited-mode-checks",
  "action-input-checks",
  "signup-cleanup-checks",
  "account-deletion-checks",
  "support-checks",
  "popups-checks",
  "popups-data-checks",
  "email-templates-checks",
  "email-delivery-checks",
  "dashboard-checks",
  "central-ai-checks",
  "ats-reports-checks",
  "expert-waitlist-checks",
  "interview-archive-checks",
  "broadcasts-checks",
  "invoices-checks",
  "mock-interviews-checks",
  "interview-packs-checks",
  "coupons-checks",
  "referrals-checks",
];
const SEPARATE = ["forwarding-checks", "payments-checks"];

const results = [];
const isWin = process.platform === "win32";

function run(name, cmd, args, env = {}) {
  const started = Date.now();
  process.stdout.write(`\n=== ${name} ===\n`);
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: isWin, env: { ...process.env, ...env } });
  const ok = r.status === 0;
  results.push({ name, result: ok ? "passed" : "FAILED", secs: Math.round((Date.now() - started) / 1000) });
  return ok;
}

async function appUp() {
  try {
    const res = await fetch(`${APP}/login`, { signal: AbortSignal.timeout(15_000) });
    return res.ok;
  } catch {
    return false;
  }
}

run("Type-check", "npx", ["tsc", "--noEmit", "-p", "."]);
run("Lint", "npx", ["eslint", "--quiet", "."]);
run("Package audit (production, high+)", "npm", ["audit", "--omit=dev", "--audit-level=high"]);

if (!existsSync(".env.local")) {
  results.push({ name: "App checks", result: "FAILED (.env.local missing)", secs: 0 });
} else if (!(await appUp())) {
  results.push({ name: "App checks", result: `FAILED (dev server not answering at ${APP}; run npm run dev)`, secs: 0 });
} else {
  for (const c of APP_CHECKS) {
    run(c, "node", ["--env-file=.env.local", "--require", STUB, "--import", "tsx", `scripts/security/${c}.mts`], { APP_URL: APP });
  }
}

const failed = results.filter((r) => r.result !== "passed");
const width = Math.max(...results.map((r) => r.name.length));
console.log("\n=========== Release check ===========");
for (const r of results) console.log(`${r.result === "passed" ? "PASS" : "FAIL"}  ${r.name.padEnd(width)}  ${r.result === "passed" ? "" : r.result}${r.secs ? `  ${r.secs}s` : ""}`);
console.log(`\nRun separately before releasing changes in those areas: ${SEPARATE.join(", ")}.`);
console.log(failed.length ? `\n${failed.length} step(s) failed. Don't release yet.` : "\nAll steps passed. Safe to release.");
process.exit(failed.length ? 1 : 0);
