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
const STYLES = path.join(ROOT, "public/styles.css");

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
  it("CSS: inner attention banner is static; topbar sticky + home layout preserved", () => {
    const css = stripCssComments(readFileSync(STYLES, "utf8"));

    // Inner attention must NOT stick over scrolled content
    const attentionBlock = css.match(
      /body\.exact-ref-v11\.cc-layout-inner\s+\.app-main\s*>\s*\.attention\.attention-v11\s*\{[^}]+\}/g,
    );
    assert.ok(attentionBlock && attentionBlock.length >= 1, "inner attention rule missing");
    for (const block of attentionBlock) {
      assert.doesNotMatch(block, /position:\s*sticky/);
      assert.doesNotMatch(block, /position:\s*fixed/);
      assert.match(block, /position:\s*static/);
    }

    // Combined topbar+attention sticky rule must not exist (was the defect)
    assert.doesNotMatch(
      css,
      /\.app-main\s*>\s*\.topbar\s*,\s*body\.exact-ref-v11\.cc-layout-inner\s+\.app-main\s*>\s*\.attention\.attention-v11\s*\{[^}]*position:\s*sticky/,
    );
    assert.doesNotMatch(
      css,
      /\.attention\.attention-v11\s*\{[^}]*position:\s*sticky[^}]*\}[\s\S]{0,80}top:\s*var\(--header-h\)/,
    );

    // Topbar sticky preserved (PR #339 scroll architecture)
    assert.match(
      css,
      /body\.exact-ref-v11\.cc-layout-inner\s+\.app-main\s*>\s*\.topbar\s*\{[^}]*position:\s*sticky/,
    );

    // Document scroll for inner pages preserved
    assert.match(css, /body\.exact-ref-v11\.cc-layout-inner\.app-shell\s*\{[^}]*overflow-y:\s*auto/);

    // Home layout: attention stays flex auto only (no sticky) — cinematic home unchanged
    const homeAttn = css.match(
      /body\.exact-ref-v11\.cc-layout-home\s+\.app-main\s*>\s*\.attention\.attention-v11\s*\{[^}]+\}/,
    );
    assert.ok(homeAttn, "home attention rule missing");
    assert.doesNotMatch(homeAttn[0], /position:\s*sticky|position:\s*fixed/);
    assert.match(
      css,
      /body\.exact-ref-v11\.cc-layout-home\s+\.app-main\s*\{[^}]*overflow:\s*hidden/,
    );
  });

  it("Chat/System: attention banner present in flow; layout modes preserved", async () => {
    await withTestServer(async ({ base, rickRoot }) => {
      writeWaitingHumanFixture(rickRoot);
      const { cookie } = await login(base);
      const headers = { cookie };

      const chat = await httpRequest(base, "GET", "/chat", { headers });
      assert.equal(chat.status, 200);
      assert.match(chat.body, /cc-layout-inner/);
      assert.doesNotMatch(chat.body, /cc-layout-home/);
      assert.match(chat.body, /class="attention attention-v11"/);
      assert.match(chat.body, /HUMAN ATTENTION REQUIRED/);
      assert.match(chat.body, /Controller phase WAITING_HUMAN|WAITING_HUMAN/);
      assert.match(chat.body, /Chat with Rick|chat-flagship|chat-thread/);

      const system = await httpRequest(base, "GET", "/system", { headers });
      assert.equal(system.status, 200);
      assert.match(system.body, /cc-layout-inner/);
      assert.match(system.body, /class="attention attention-v11"/);
      assert.match(system.body, /HUMAN ATTENTION REQUIRED/);

      const home = await httpRequest(base, "GET", "/", { headers });
      assert.equal(home.status, 200);
      assert.match(home.body, /cc-layout-home/);
      assert.doesNotMatch(home.body, /cc-layout-inner/);
      assert.match(home.body, /class="attention attention-v11"/);
      assert.match(home.body, /home-exact-ref|orch-card|home-dense/);
    });
  });
});
