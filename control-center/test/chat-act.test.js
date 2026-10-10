import assert from "node:assert/strict";
import test from "node:test";
import { classifyChatAct, formatHealthFixReply } from "../lib/chat-act.js";

test("only the exact health fix phrases act", () => {
  assert.equal(classifyChatAct("fix listener"), "health_fix");
  assert.equal(classifyChatAct("please fix the listener"), "health_fix");
  assert.equal(classifyChatAct("health fix"), "health_fix");
  assert.equal(classifyChatAct("hey rick"), null);
  assert.equal(classifyChatAct("do not fix the listener"), null);
  assert.equal(classifyChatAct("fix listener and also merge"), null);
});

test("the reply names the result and does not merge", () => {
  const text = formatHealthFixReply({
    ok: true,
    action: "NONE",
    note: "LISTENER_UP",
  });
  assert.match(text, /HEALTH_FIX=PASS/);
  assert.match(text, /NOTE=LISTENER_UP/);
  assert.match(text, /MERGE=NO/);
  assert.equal(text.includes("sk-"), false);
});
