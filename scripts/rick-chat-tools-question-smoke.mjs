// Smoke: a question about what Rick himself can do (tools, shell, access) goes to the model; every other
// diagnostics question keeps its read-only probe. Drives the chat's own route label, not only the helper.
//   node scripts/rick-chat-tools-question-smoke.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "chat-tools-question-smoke-"));
process.env.CONTROL_CENTER_DATA_DIR = dataDir; // the chat module opens its data folder on load: a throwaway one
try {
  const { classifyChatRouteIntent } = await import("../control-center/lib/rick-chat.js");
  const { isLocalDiagnosticIntent, isOwnToolsQuestion, READ_ONLY_ROUTE_NOTE, formatCapabilityCheckReply } = await import("../control-center/lib/local-diagnostics/chat.js");
  const { TO_MODEL, TO_PROBE } = await import("../control-center/test/chat-tools-question-phrases.js");
  for (const q of TO_MODEL) {
    assert.equal(isOwnToolsQuestion(q), true, `should go to the model: ${q}`);
    assert.notEqual(classifyChatRouteIntent(q).tentativeRouteKind, "localDiagnostics", `route label should not be diagnostics: ${q}`);
  }
  for (const q of TO_PROBE) {
    assert.equal(isOwnToolsQuestion(q), false, `should stay on the diagnostics route: ${q}`);
    assert.equal(isLocalDiagnosticIntent(q), true, `should still be a diagnostics question: ${q}`);
    assert.equal(classifyChatRouteIntent(q).tentativeRouteKind, "localDiagnostics", `route label should be diagnostics: ${q}`);
  }
  const fixed = formatCapabilityCheckReply({ tools: ["process.status"], aliases: ["rick_local"] }, { epistemology: "OBSERVED", running: true, requestId: "ldiag_smoke" });
  assert.ok(fixed.includes(READ_ONLY_ROUTE_NOTE), "the fixed reply must say its limits are the read-only route's");
  console.log(`CHAT_TOOLS_QUESTION_SMOKE=PASS to_model=${TO_MODEL.length} to_probe=${TO_PROBE.length} route_note=YES`);
} finally {
  fs.rmSync(dataDir, { recursive: true, force: true });
}
