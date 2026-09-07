/**
 * Brave Activation Stage 1 audit — structural + STOP checks.
 */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
let pass = 0;
let fail = 0;

function ok(id: string, detail: string) {
  pass += 1;
  console.log(`PASS  ${id} — ${detail}`);
}
function bad(id: string, detail: string) {
  fail += 1;
  console.log(`FAIL  ${id} — ${detail}`);
}

function exists(rel: string): boolean {
  return fs.existsSync(path.join(root, rel));
}

function read(rel: string): string {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

async function main() {
  console.log("\n=== RICK BRAVE ACTIVATION STAGE 1 AUDIT ===\n");

  const docs = [
    "RICK_BRAVE_ACTIVATION_STAGE_1_REPORT.md",
    "RICK_BRAVE_ACTIVATION_STAGE_1_AUDIT.md",
    "RICK_BRAVE_LIVE_ACCEPTANCE.md",
    "scripts/rick-brave-stage1-smoke.ts",
    "scripts/rick-brave-stage1-audit.ts",
    "scripts/rick-brave-live-acceptance.ts",
    "src/lib/rick-cyber/brave-activation.ts",
    "src/lib/rick-research/query-sanitize.ts",
    "src/lib/rick-opportunity/live-research.ts",
  ];
  for (const d of docs) {
    if (exists(d)) ok(`doc:${path.basename(d)}`, d);
    else bad(`doc:${path.basename(d)}`, `missing ${d}`);
  }

  const pkg = JSON.parse(read("package.json")) as {
    scripts: Record<string, string>;
  };
  for (const s of ["smoke:brave-stage1", "audit:brave-stage1", "test:brave-live"]) {
    if (pkg.scripts[s]) ok(`npm:${s}`, pkg.scripts[s]);
    else bad(`npm:${s}`, "missing");
  }

  const brave = read("src/lib/rick-research/adapters/brave-search.ts");
  if (/redirect:\s*"error"/.test(brave)) ok("redirect_policy", "credentials never follow redirects");
  else bad("redirect_policy", "redirect:error missing");
  if (/api\.search\.brave\.com/.test(brave)) ok("host_bind", "api.search.brave.com");
  else bad("host_bind", "host missing");
  if (/HTTPS REQUIRED|requireHttps|protocol !== "https:"/.test(brave))
    ok("https_only", "https enforced");
  else bad("https_only", "missing");
  if (/MAX_RETRIES|RETRY_BASE/.test(brave)) ok("retry", "bounded retry");
  else bad("retry", "missing");
  if (/AbortSignal\.timeout/.test(brave)) ok("timeout", "bounded timeout");
  else bad("timeout", "missing");
  if (/SECURITY_BLOCKED|getBraveProviderStatus/.test(brave))
    ok("security_gate", "activation gate wired");
  else bad("security_gate", "missing");
  if (/assertSanitizedSearchQuery|sanitizeExternalSearchQuery/.test(brave))
    ok("sanitize", "query sanitization");
  else bad("sanitize", "missing");

  const gate = read("src/lib/rick-cyber/provider-gate.ts");
  if (/braveActivationStage/.test(gate)) ok("gate_stage1", "Brave Stage 1 path");
  else bad("gate_stage1", "missing");

  const pipe = read("src/lib/rick-research/pipeline.ts");
  if (/attachFreshnessAssessments/.test(pipe) && /attachVerification/.test(pipe))
    ok("eyes_pipeline", "Stage 11–13 on live");
  else bad("eyes_pipeline", "missing attach");
  if (/fixture fallback forbidden/i.test(pipe)) ok("no_fixture_fallback", "live fail closed");
  else bad("no_fixture_fallback", "missing");

  const stopScan = [
    brave,
    read("src/lib/rick-opportunity/live-research.ts"),
    read("src/lib/rick-cyber/brave-activation.ts"),
  ].join("\n");
  if (
    !/etsy\.com\/v3|googleapis\.com\/youtube|youtube\.googleapis|stripe\.com\/v1|autoPublish\s*=\s*true|autoSpend\s*=\s*true/i.test(
      stopScan,
    )
  )
    ok("stop_apis", "no Etsy/YouTube/payments/auto-exec");
  else bad("stop_apis", "forbidden API markers");

  if (!/NEXT_PUBLIC_BRAVE/.test(stopScan)) ok("no_public_key", "no NEXT_PUBLIC Brave key");
  else bad("no_public_key", "NEXT_PUBLIC found");

  const liveDoc = exists("RICK_BRAVE_LIVE_ACCEPTANCE.md")
    ? read("RICK_BRAVE_LIVE_ACCEPTANCE.md")
    : "";
  if (/NOT RUN|REAL CREDENTIAL NOT CONFIGURED|PASS|FAIL/.test(liveDoc))
    ok("live_acceptance_doc", "acceptance status present");
  else bad("live_acceptance_doc", "missing status");

  console.log(`\n=== SUMMARY ===\nPASS=${pass} FAIL=${fail}\n`);
  if (fail) {
    console.log("BRAVE ACTIVATION STAGE 1 AUDIT: FAIL");
    process.exit(1);
  }
  console.log("BRAVE ACTIVATION STAGE 1 AUDIT: PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
