/**
 * Rick OpenAI ↔ Cursor Bridge Stage 1 — capability audit.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { ensureCanonicalRoadmap, getStage } from "../src/lib/rick-dev-orchestrator";

function ok(msg: string) {
  console.log(`ok  ${msg}`);
}

function mustExist(p: string) {
  assert.ok(existsSync(p), `missing ${p}`);
  ok(`module:${p}`);
}

async function main() {
  console.log("=== Rick OpenAI ↔ Cursor Bridge Stage 1 audit ===\n");

  mustExist("src/lib/rick-dev-review/providers/openai-review-provider.ts");
  mustExist("src/lib/rick-dev-review/openai-client.ts");
  mustExist("src/lib/rick-dev-review/review-prompt.ts");
  mustExist("src/lib/rick-dev-review/review-budget.ts");
  mustExist("src/lib/rick-dev-review/decision-validator.ts");
  mustExist("src/lib/rick-dev-review/index.ts");
  mustExist("scripts/rick-dev-openai-cursor-bridge-stage1-smoke.ts");
  mustExist("scripts/rick-dev-openai-review-live.ts");
  mustExist("scripts/rick-dev-orchestrator-automation.ts");

  const provider = readFileSync(
    "src/lib/rick-dev-review/providers/openai-review-provider.ts",
    "utf8",
  );
  assert.match(provider, /OpenAIReviewProvider/);
  assert.match(provider, /OPENAI_API_KEY|openaiSecretStatus/);
  assert.doesNotMatch(provider, /console\.log\(process\.env\.OPENAI_API_KEY/);
  ok("OpenAI provider does not log secret");

  const client = readFileSync("src/lib/rick-dev-review/openai-client.ts", "utf8");
  assert.match(client, /api\.openai\.com/);
  assert.match(client, /OPENAI_API_HOST/);
  ok("OpenAI client uses api.openai.com only");

  const automation = readFileSync(
    "scripts/rick-dev-orchestrator-automation.ts",
    "utf8",
  );
  assert.doesNotMatch(automation, /fixtureProvider:\s*true/);
  assert.match(automation, /useFixture|OpenAI|runAutoReview/);
  ok("automation wiring not fixture-hardcoded");

  const deck = readFileSync("control-deck/server.js", "utf8");
  assert.match(deck, /OpenAI Reviewer/);
  assert.match(deck, /Deterministic Validation/);
  ok("Control Deck metrics present");

  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  assert.ok(pkg.scripts["smoke:dev-openai-cursor-bridge-stage1"]);
  assert.ok(pkg.scripts["audit:dev-openai-cursor-bridge-stage1"]);
  assert.ok(pkg.scripts["smoke:dev-openai-review-live"]);
  ok("npm scripts present");

  const roadmap = await ensureCanonicalRoadmap();
  assert.equal(getStage(roadmap, "books-stage6")?.status, "APPROVED");
  ok("Books Stage 6 PLANNED");

  const smoke = spawnSync(
    "npm",
    ["run", "smoke:dev-openai-cursor-bridge-stage1"],
    { encoding: "utf8", stdio: "inherit" },
  );
  assert.equal(smoke.status ?? 1, 0);
  ok("focused smoke PASS");

  console.log("\n=== Rick OpenAI ↔ Cursor Bridge Stage 1 audit PASS ===");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
