// Smoke: a question about Rick's own tools goes to the model; every other diagnostics question keeps its read-only probe.
//   node scripts/rick-chat-tools-question-smoke.mjs
import assert from "node:assert/strict";
import { isLocalDiagnosticIntent, isOwnToolsQuestion } from "../control-center/lib/local-diagnostics/chat.js";

const toModel = ["can you use your tools in this chat now", "what tools do you have", "can you see your tools?", "do you have tool access"];
const toProbe = ["run a diagnostic", "check your status", "are you connected to rick-3090", "what is running right now on my pc", "do you have diagnostic access", "what can you check from this chat"];
for (const q of toModel) assert.equal(isOwnToolsQuestion(q), true, `should go to the model: ${q}`);
for (const q of toProbe) {
  assert.equal(isOwnToolsQuestion(q), false, `should stay on the diagnostics route: ${q}`);
  assert.equal(isLocalDiagnosticIntent(q), true, `should still be a diagnostics question: ${q}`);
}
console.log(`CHAT_TOOLS_QUESTION_SMOKE=PASS to_model=${toModel.length} to_probe=${toProbe.length}`);
