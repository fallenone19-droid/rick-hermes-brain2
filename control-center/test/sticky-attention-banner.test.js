/**
 * Control Center — sticky attention banner fix.
 * Inner-page attention rail must scroll with content (not sticky/fixed overlay).
 * Home layout + PR #339 scroll architecture (topbar sticky, document scroll) preserved.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withTestServer, httpRequest, login } from "./helpers.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

function writeWaitingHumanFixture(rickRoot) {
  const hermes = path.join(rickRoot, ".hermes/development");
  mkdirSync(hermes, { recursive: true });
  writeFileSync(
    path.join(hermes, "AUTONOMOUS_CONTROLLER.json"),
    JSON.stringify({
      phase: "WAITING_HUMAN",
      activeStageId: null,
      nextStageId: "fixture-stage",
      revisionCycle: 0,
      maxRevisionCycles: 3,
      lastDecision: "ESCALATE",
      interruption: {
        kind: "HUMAN_REQUIRED",
        detail: "Controller phase WAITING_HUMAN",
        at: new Date().toISOString(),
      },
      knownLimitations: [],
      usage: {},
    }),
    "utf8",
  );
}

describe("control-center sticky attention banner fix", () => {
  it("CSS: the attention banner sits in normal flow on every page (one shared stylesheet)", () => {
    const homeCss = readFileSync(path.join(ROOT, "public/home.css"), "utf8");
    const homeAttn = homeCss.match(/\.attention,\s*\.flash\s*\{[^}]+\}/);
    assert.ok(homeAttn, "attention rule missing");
    assert.doesNotMatch(homeAttn[0], /position:\s*sticky|position:\s*fixed/);
    const innerCss = stripCssComments(readFileSync(path.join(ROOT, "public/inner.css"), "utf8"));
    assert.doesNotMatch(innerCss, /\.attention[^{]*\{[^}]*position:\s*(sticky|fixed)/);
  });

  it("Chat/System: attention banner present in flow; layout modes preserved", async () => {
    await withTestServer(async ({ base, rickRoot }) => {
      writeWaitingHumanFixture(rickRoot);
      const { cookie } = await login(base);
      const headers = { cookie };

      const chat = await httpRequest(base, "GET", "/chat", { headers });
      assert.equal(chat.status, 200);
      assert.match(chat.body, /inner-shell/);
      assert.match(chat.body, /class="attention"/);
      assert.match(chat.body, /HUMAN ATTENTION REQUIRED/);
      assert.match(chat.body, /Controller phase WAITING_HUMAN|WAITING_HUMAN/);
      assert.match(chat.body, /Chat with Rick|chat-flagship|chat-thread/);

      const system = await httpRequest(base, "GET", "/system", { headers });
      assert.equal(system.status, 200);
      assert.match(system.body, /inner-shell/);
      assert.match(system.body, /class="attention"/);
      assert.match(system.body, /HUMAN ATTENTION REQUIRED/);

      const home = await httpRequest(base, "GET", "/", { headers });
      assert.equal(home.status, 200);
      assert.doesNotMatch(home.body, /inner-shell/);
      assert.match(home.body, /class="attention"/);
      assert.match(home.body, /HUMAN ATTENTION REQUIRED/);
      assert.match(home.body, /data-home="1"/);
    });
  });
});
