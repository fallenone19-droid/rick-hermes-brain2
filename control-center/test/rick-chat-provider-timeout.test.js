/**
 * Rick Chat provider timeout alignment — server 120s, client 150s.
 * Proves bounded timeouts, client > server, safe timeout copy, no secrets.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  RICK_PROVIDER_TIMEOUT_MS,
  providerFetchFailureReply,
  CHAT_CAN_BYPASS_AUTHORITY,
  CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL,
  CHAT_GIT_PUSH_CAPABILITY,
} from "../lib/rick-chat.js";
import { matchLocalActionIntent } from "../lib/local-actions/chat.js";
import {
  ARBITRARY_POWERSHELL_AVAILABLE,
  MODEL_GENERATED_SHELL_EXECUTABLE,
} from "../lib/local-actions/index.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const UX_JS = fs.readFileSync(path.join(ROOT, "public/rick-chat-ux.js"), "utf8");
const CHAT_JS = fs.readFileSync(path.join(ROOT, "lib/rick-chat.js"), "utf8");

describe("Rick Chat provider timeout alignment", () => {
  it("server provider timeout is exactly 120000 ms", () => {
    assert.equal(RICK_PROVIDER_TIMEOUT_MS, 120_000);
    assert.match(CHAT_JS, /AbortSignal\.timeout\(RICK_PROVIDER_TIMEOUT_MS\)/);
    assert.doesNotMatch(CHAT_JS, /AbortSignal\.timeout\(60_000\)/);
  });

  it("client async Chat timeout is exactly 150000 ms", () => {
    assert.match(UX_JS, /RICK_CHAT_REQUEST_TIMEOUT_MS\s*=\s*150_000/);
    assert.match(UX_JS, /RICK_CHAT_REQUEST_TIMEOUT_MS\)/);
    assert.doesNotMatch(UX_JS, /timeoutMs\s*=\s*90_000/);
    assert.doesNotMatch(UX_JS, /=\s*90_000/);
  });

  it("client timeout is greater than server timeout", () => {
    const m = UX_JS.match(/RICK_CHAT_REQUEST_TIMEOUT_MS\s*=\s*(\d[\d_]*)/);
    assert.ok(m);
    const clientMs = Number(String(m[1]).replace(/_/g, ""));
    assert.equal(clientMs, 150_000);
    assert.ok(clientMs > RICK_PROVIDER_TIMEOUT_MS);
  });

  it("timeouts remain bounded (not unlimited)", () => {
    assert.ok(RICK_PROVIDER_TIMEOUT_MS > 0 && RICK_PROVIDER_TIMEOUT_MS < 600_000);
    assert.match(UX_JS, /AbortController/);
    assert.match(UX_JS, /controller\.abort/);
  });

  it("provider timeout produces distinguished safe user-visible error", () => {
    const timeoutErr = new Error("The operation was aborted due to timeout");
    timeoutErr.name = "TimeoutError";
    const reply = providerFetchFailureReply(timeoutErr);
    assert.match(reply, /^RICK PROVIDER TIMEOUT —/);
    assert.match(reply, /120 seconds/);
    assert.doesNotMatch(reply, /RICK CONNECTION UNAVAILABLE/);
    assert.doesNotMatch(reply, /OLLAMA_API_KEY|Bearer |sk-[A-Za-z0-9]/);
    assert.doesNotMatch(reply, /stack|at\s+\S+\s+\(/i);
  });

  it("non-timeout connection errors keep CONNECTION UNAVAILABLE wording", () => {
    const reply = providerFetchFailureReply(new Error("fetch failed"));
    assert.match(reply, /^RICK CONNECTION UNAVAILABLE —/);
    assert.doesNotMatch(reply, /RICK PROVIDER TIMEOUT/);
    assert.doesNotMatch(reply, /OLLAMA_API_KEY|sk-[A-Za-z0-9]/);
  });

  it("AbortError also treated as provider timeout", () => {
    const err = new Error("aborted");
    err.name = "AbortError";
    assert.match(providerFetchFailureReply(err), /^RICK PROVIDER TIMEOUT —/);
  });

  it("security walls unchanged", () => {
    assert.equal(CHAT_CAN_BYPASS_AUTHORITY, false);
    assert.equal(CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL, false);
    assert.equal(ARBITRARY_POWERSHELL_AVAILABLE, false);
    assert.equal(MODEL_GENERATED_SHELL_EXECUTABLE, false);
    assert.equal(CHAT_GIT_PUSH_CAPABILITY, "DEFERRED_STAGE_2B");
  });

  it("Stage 2A.5 reference still does not execute", () => {
    const t = `Use only your Stage 1 read-only local diagnostics.
The previous action was:
powershell.run_control_center_tests
Do not execute the tests again.
Do not run any Stage 2A action.`;
    assert.equal(matchLocalActionIntent(t), null);
  });

  it("positive Stage 2A execute still matches SAFE_LOCAL", () => {
    const t = `Use your Stage 2A LOCAL ACTION BROKER.
Execute only the registered action:
actionId = powershell.run_control_center_tests`;
    const m = matchLocalActionIntent(t);
    assert.ok(m);
    assert.equal(m.actionId, "powershell.run_control_center_tests");
    assert.equal(m.authorityClass, "SAFE_LOCAL_OPERATION");
  });
});
