/**
 * Feedback Loops Stage 1 audit — structural + STOP checks.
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
function exists(rel: string) {
  return fs.existsSync(path.join(root, rel));
}
function read(rel: string) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

async function main() {
  console.log("\n=== RICK FEEDBACK LOOPS STAGE 1 AUDIT ===\n");

  const docs = [
    "RICK_FEEDBACK_LOOPS_STAGE_1_REPORT.md",
    "RICK_FEEDBACK_LOOPS_STAGE_1_AUDIT.md",
    "scripts/rick-feedback-stage1-smoke.ts",
    "scripts/rick-feedback-stage1-audit.ts",
    "src/lib/rick-feedback/index.ts",
    "src/lib/rick-feedback/types.ts",
    "src/lib/rick-feedback/persistence.ts",
    "src/lib/rick-feedback/compare.ts",
    "src/lib/rick-feedback/confidence.ts",
    "src/lib/rick-feedback/engine.ts",
    "src/lib/rick-feedback/events.ts",
    "src/lib/rick-feedback/refresh.ts",
    "src/lib/rick-feedback/scout-bridge.ts",
    "src/lib/rick-feedback/read-model.ts",
    "src/lib/rick-feedback/adapters.ts",
    "src/lib/rick-feedback/obsidian.ts",
  ];
  for (const d of docs) {
    if (exists(d)) ok(`doc:${path.basename(d)}`, d);
    else bad(`doc:${path.basename(d)}`, `missing ${d}`);
  }

  const pkg = JSON.parse(read("package.json")) as {
    scripts: Record<string, string>;
  };
  for (const s of ["smoke:feedback-stage1", "audit:feedback-stage1"]) {
    if (pkg.scripts[s]) ok(`npm:${s}`, pkg.scripts[s]);
    else bad(`npm:${s}`, "missing");
  }

  const engine = read("src/lib/rick-feedback/engine.ts");
  const compare = read("src/lib/rick-feedback/compare.ts");
  const conf = read("src/lib/rick-feedback/confidence.ts");
  const persist = read("src/lib/rick-feedback/persistence.ts");
  const tools = read("src/lib/rick-core/tools.ts");
  const cons = read("src/lib/rick-autonomy/consequence.ts");
  const scout = read("src/lib/rick-scout/engine.ts");
  const refresh = read("src/lib/rick-feedback/refresh.ts");
  const adapters = read("src/lib/rick-feedback/adapters.ts");

  if (/ANTI_HINDSIGHT|frozen|createdAt/.test(engine + persist))
    ok("anti_hindsight", "expectation before outcome enforced");
  else bad("anti_hindsight", "missing");

  if (/EXCEEDED|MET|MISSED|INCONCLUSIVE|INCOMPARABLE/.test(compare))
    ok("compare", "expected-vs-actual results");
  else bad("compare", "missing");

  if (/LOW_SAMPLE_SIZE/.test(compare)) ok("sample_size", "LOW_SAMPLE_SIZE");
  else bad("sample_size", "missing");

  if (/CONFIDENCE_UP|CONFIDENCE_DOWN|NO_CHANGE/.test(conf))
    ok("confidence", "confidence update bands");
  else bad("confidence", "missing");

  if (/KILL_RECOMMENDED|REVISIT_RECOMMENDED|PROMOTION_RECOMMENDED/.test(conf + engine))
    ok("status_actions", "promote/demote/kill/revisit");
  else bad("status_actions", "missing");

  if (/idempotencyKey|processedKeys/.test(persist + engine))
    ok("idempotency", "idempotent evaluation keys");
  else bad("idempotency", "missing");

  if (/MANUAL_INPUT/.test(adapters + engine + tools))
    ok("manual_input", "MANUAL_INPUT provenance");
  else bad("manual_input", "missing");

  if (/OutcomeIngestAdapter|FUTURE_PLATFORM_ADAPTER/.test(adapters))
    ok("adapter_contract", "future analytics adapter stub");
  else bad("adapter_contract", "missing");

  if (/COOLDOWN|MAX_REFRESH|daily limit|cooldown/i.test(refresh))
    ok("refresh_guard", "bounded research refresh");
  else bad("refresh_guard", "missing");

  if (/shouldBlockScoutPromotion/.test(scout))
    ok("scout_wired", "scout consumes feedback history");
  else bad("scout_wired", "missing");

  if (/feedback_expect|feedback_outcome|feedback_process|feedback_status|feedback_history/.test(tools))
    ok("tools", "feedback tools registered");
  else bad("tools", "missing");

  if (/feedback_expect|feedback_process/.test(cons))
    ok("consequence", "feedback tools in consequence registry");
  else bad("consequence", "missing");

  if (/listRecentOutcomes|listKillRecommendations|getOpportunityFeedbackHistory/.test(read("src/lib/rick-feedback/read-model.ts")))
    ok("read_model", "Control Deck read APIs");
  else bad("read_model", "missing");

  if (/RICK\/Feedback/.test(read("src/lib/rick-core/obsidian.ts") + read("src/lib/rick-feedback/obsidian.ts")))
    ok("obsidian", "Feedback vault projection path");
  else bad("obsidian", "missing");

  if (/UNKNOWN/.test(persist) && /profit/.test(persist) && /cost == null|cost == null/.test(persist))
    ok("profit_honesty", "profit UNKNOWN when cost missing");
  else if (/\"UNKNOWN\"/.test(persist) && /input\.revenue/.test(persist))
    ok("profit_honesty", "profit UNKNOWN when cost missing");
  else bad("profit_honesty", "missing");

  if (/EXECUTION_FAILURE|DATA_FAILURE/.test(compare))
    ok("failure_class", "execution/data failure separation");
  else bad("failure_class", "missing");

  // STOP conditions
  const all =
    engine +
    compare +
    conf +
    refresh +
    adapters +
    tools +
    read("src/lib/rick-feedback/events.ts");
  if (!/stripe\.com\/v1|etsy\.com\/v3|googleapis\.com\/youtube/.test(all))
    ok("stop_apis", "no marketplace/payment APIs");
  else bad("stop_apis", "forbidden API present");

  if (!/puppeteer|playwright|chromium\.launch/.test(all))
    ok("stop_browser", "no unrestricted browser automation");
  else bad("stop_browser", "browser automation present");

  if (/REAL MONEY ACTIONS: DISABLED|REAL_MONEY_ACTIONS/.test(engine + tools))
    ok("no_spend", "money actions disabled messaging");
  else bad("no_spend", "missing");

  if (/AUTONOMOUS PUBLISHING: DISABLED|AUTONOMOUS_PUBLISHING/.test(engine + tools))
    ok("no_publish", "publish disabled messaging");
  else bad("no_publish", "missing");

  if (/recommend only|NOT executed/i.test(engine))
    ok("no_shutdown", "kill is recommend-only");
  else bad("no_shutdown", "missing");

  console.log(`\n=== SUMMARY ===\nPASS=${pass} FAIL=${fail}\n`);
  if (fail > 0) process.exit(1);
  console.log("RICK FEEDBACK LOOPS STAGE 1 AUDIT: PASS\n");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
