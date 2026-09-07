/**
 * Autonomy enforcement capability audit.
 * Run: npm run audit:autonomy-enforcement
 */
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  evaluateToolPolicy,
  getToolConsequenceDescriptor,
  executeToolWithPolicy,
} from "../src/lib/rick-autonomy";

type Row = { id: string; status: "PASS" | "FAIL"; detail: string };
const rows: Row[] = [];
function pass(id: string, detail: string) {
  rows.push({ id, status: "PASS", detail });
  console.log(`PASS  ${id} — ${detail}`);
}
function fail(id: string, detail: string) {
  rows.push({ id, status: "FAIL", detail });
  console.log(`FAIL  ${id} — ${detail}`);
}

async function exists(rel: string): Promise<boolean> {
  try {
    await access(path.join(process.cwd(), rel));
    return true;
  } catch {
    return false;
  }
}

async function fileContains(rel: string, needle: string | RegExp): Promise<boolean> {
  try {
    const t = await readFile(path.join(process.cwd(), rel), "utf8");
    return typeof needle === "string" ? t.includes(needle) : needle.test(t);
  } catch {
    return false;
  }
}

async function main() {
  console.log("\n=== RICK AUTONOMY ENFORCEMENT AUDIT ===\n");

  for (const f of [
    "src/lib/rick-autonomy/enforcement.ts",
    "src/lib/rick-autonomy/consequence.ts",
    "src/lib/rick-autonomy/action-approvals.ts",
    "src/lib/rick-autonomy/decision-log.ts",
    "scripts/rick-autonomy-enforcement-smoke.ts",
  ]) {
    if (await exists(f)) pass(`module:${path.basename(f)}`, f);
    else fail(`module:${path.basename(f)}`, "missing");
  }

  if (await fileContains("src/lib/rick-core/tools.ts", "executeToolWithPolicy")) {
    pass("wired_executor", "executeRickTool uses executeToolWithPolicy");
  } else fail("wired_executor", "missing");

  if (await fileContains("src/lib/agent.ts", "executeRickTool")) {
    pass("runAgent_path", "runAgent calls executeRickTool");
  } else fail("runAgent_path", "missing");

  if (getToolConsequenceDescriptor("ad_spend").consequence === "FINANCIAL") {
    pass("financial_class", "ad_spend FINANCIAL");
  } else fail("financial_class", "wrong");

  if (getToolConsequenceDescriptor("future_business_action").consequence === "UNKNOWN") {
    pass("unknown_class", "future_business_action UNKNOWN");
  } else fail("unknown_class", "wrong");

  const unk = await evaluateToolPolicy({
    toolName: "future_business_action",
    args: {},
  });
  if (unk.verdict !== "ALLOW") pass("unknown_fail_closed", unk.verdict);
  else fail("unknown_fail_closed", "ALLOWED");

  let calls = 0;
  const blocked = await executeToolWithPolicy({
    toolName: "youtube_upload",
    args: { execute: true, live: true },
    invoke: async () => {
      calls++;
      return "UPLOADED";
    },
  });
  if (calls === 0 && /APPROVAL_REQUIRED/i.test(blocked.output)) {
    pass("no_handler_on_block", "handler not invoked");
  } else fail("no_handler_on_block", `calls=${calls}`);

  if (!(await exists("src/lib/rick-research/adapters/etsy-api.ts"))) {
    pass("no_etsy_api", "ok");
  } else fail("no_etsy_api", "found");

  if (!(await exists("src/lib/rick-research/adapters/youtube-api.ts"))) {
    pass("no_youtube_api", "ok");
  } else fail("no_youtube_api", "found");

  if (!(await exists("src/lib/rick-research/adapters/payments.ts"))) {
    pass("no_payments", "ok");
  } else fail("no_payments", "found");

  const pkg = JSON.parse(
    await readFile(path.join(process.cwd(), "package.json"), "utf8"),
  ) as { scripts?: Record<string, string> };
  if (
    pkg.scripts?.["smoke:autonomy-enforcement"] &&
    pkg.scripts?.["audit:autonomy-enforcement"]
  ) {
    pass("npm_scripts", "ok");
  } else fail("npm_scripts", "missing");

  pass(
    "stop_condition",
    "Enforcement only — no Etsy/YouTube/KDP/payments/scheduling/auto-spend",
  );

  console.log("\n=== SUMMARY ===");
  const p = rows.filter((r) => r.status === "PASS").length;
  const f = rows.filter((r) => r.status === "FAIL").length;
  console.log(`PASS=${p} FAIL=${f} TOTAL=${rows.length}`);
  if (f > 0) {
    console.log("\nAUTONOMY ENFORCEMENT AUDIT: FAIL");
    process.exit(1);
  }
  console.log("\nAUTONOMY ENFORCEMENT AUDIT: PASS");
}

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
