import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { approvalCards } from "../lib/app-api.js";
import { discordGateToAttentionItem, VERIFIED_APPROVALS_CHANNEL_ID } from "../lib/discord-gate-inbox.js";
import { approvalsInboxPageHtml } from "../lib/stage-a-pages.js";
import { plainEnglishWhat, approvalText } from "../../scripts/ntfy-push.mjs";

const head = "a".repeat(40);
const card = {
  version: 1,
  what_it_does: "Fixes Rick's phone alerts so you actually get notified when he needs you.",
  why_it_matters: "Right now some alerts never reach you, so Rick can wait without you knowing.",
  risk: "AMBER",
  risk_reason: "It changes how Rick checks for problems and tells you about them.",
  what_changes: "You start receiving the missing alerts in the Rick app.",
  what_could_go_wrong: "You could get a few extra test messages at first.",
  how_to_undo: "Ask Rick to go back to the previous version.",
  business_effect: null,
  written_by: "supervisor",
  model: "test",
};
const red = { ...card, risk: "RED", business_effect: "Lists 3 coloring books on Amazon under your account at $6.99 each." };

function gate(overrides = {}) {
  return {
    gate_id: "dhg_aabbccddeeff0011",
    status: "PENDING",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 546,
    roadmap_item: "loop-alerts-reliable",
    bound_head: head,
    bound_diff_sha256: "b".repeat(64),
    bound_base_sha: "c".repeat(40),
    human_gate_channel_id: VERIFIED_APPROVALS_CHANNEL_ID,
    human_gate_channel_verified: true,
    created_at: "2026-10-13T20:33:00.000Z",
    ...overrides,
  };
}

function withGates(gates, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plain-gates-"));
  for (const g of gates) fs.writeFileSync(path.join(dir, `${g.gate_id}.json`), JSON.stringify(g));
  const prev = process.env.RICK_DISCORD_GATE_INBOX_DIR;
  process.env.RICK_DISCORD_GATE_INBOX_DIR = dir;
  try {
    return fn({ RICK_DISCORD_GATE_INBOX_DIR: dir });
  } finally {
    if (prev === undefined) delete process.env.RICK_DISCORD_GATE_INBOX_DIR;
    else process.env.RICK_DISCORD_GATE_INBOX_DIR = prev;
  }
}

test("the attention item leads with the plain card and keeps the technical text for Details", () => {
  const item = discordGateToAttentionItem(gate({ plain_summary: card, risk_color: "AMBER", changed_files: ["scripts/a.mjs"] }));
  assert.equal(item.what, card.what_it_does);
  assert.equal(item.why, card.why_it_matters);
  assert.equal(item.riskColor, "AMBER");
  assert.equal(item.technicalWhat, "PR 546 merge");
  assert.deepEqual(item.changedFiles, ["scripts/a.mjs"]);
  assert.equal(item.actionable, true);
});

test("a gate made before the card existed keeps its old wording", () => {
  const item = discordGateToAttentionItem(gate());
  assert.equal(item.what, "PR 546 merge");
  assert.equal(item.plainCard, null);
  assert.equal(item.riskColor, null);
});

test("phone app: title and body lead with the plain card; the old fields stay", () => {
  withGates([gate({ plain_summary: card }), gate({ gate_id: "dhg_0000000000000002", pr_number: 547, created_at: "2026-10-13T20:00:00.000Z" })], (env) => {
    const cards = approvalCards(env);
    const withCard = cards.find((c) => c.gateId === "dhg_aabbccddeeff0011");
    assert.match(withCard.title, /^\[AMBER\] Fixes Rick's phone alerts/);
    assert.match(withCard.body, /^What it does: Fixes Rick's phone alerts/);
    assert.match(withCard.body, /Risk: AMBER \(changes how Rick runs\)/);
    assert.match(withCard.body, /How to undo it: /);
    assert.match(withCard.body, /\n\nDetails\nPR 546 merge\./);
    assert.ok(withCard.body.indexOf("What it does") < withCard.body.indexOf("Details"));
    assert.equal(withCard.risk, "AMBER");
    assert.equal(withCard.plain.whatItDoes, card.what_it_does);
    // the fields the phone app already reads are still there and still the right type
    for (const key of ["gateId", "title", "body", "status", "canDecide", "prNumber", "createdAt", "replacesEarlier", "taskName"]) assert.ok(key in withCard, key);
    assert.equal(typeof withCard.title, "string");
    assert.equal(typeof withCard.body, "string");
    const old = cards.find((c) => c.gateId === "dhg_0000000000000002");
    assert.equal(old.risk, null);
    assert.equal(old.plain, null);
    assert.doesNotMatch(old.body, /Details/);
  });
});

test("Command Center: plain card first, a colour badge, and the technical table inside a Details fold", () => {
  withGates([gate({ plain_summary: card, changed_files: ["scripts/rick-ntfy-watch.mjs"] })], () => {
    const html = approvalsInboxPageHtml({ csrf: "t", filter: {} });
    assert.match(html, /class="plain-card risk-amber"/);
    assert.match(html, /<span class="badge warn">AMBER<\/span>/);
    assert.match(html, /<h3>What it does<\/h3><p>Fixes Rick&#39;s phone alerts|<h3>What it does<\/h3><p>Fixes Rick's phone alerts/);
    assert.match(html, /<h3>What could go wrong<\/h3>/);
    assert.match(html, /<details class="tech-details"><summary>Details/);
    const plainAt = html.indexOf('class="plain-card');
    const detailsAt = html.indexOf('<details class="tech-details">');
    const tableAt = html.indexOf("Approval ID / evidence");
    assert.ok(plainAt > 0 && plainAt < detailsAt && detailsAt < tableAt, "plain card, then the fold, then the table");
    assert.match(html, /Files touched/);
    assert.match(html, /<\/details>/);
  });
});

test("Command Center: a RED card shows the business effect in bold", () => {
  withGates([gate({ plain_summary: red })], () => {
    const html = approvalsInboxPageHtml({ csrf: "t", filter: {} });
    assert.match(html, /class="plain-card risk-red"/);
    assert.match(html, /<span class="badge bad">RED<\/span>/);
    assert.match(html, /<h3>Business effect<\/h3><p><strong>Lists 3 coloring books on Amazon/);
  });
});

test("phone notification: one line with the colour; RED adds the business effect; old gates unchanged", () => {
  assert.equal(plainEnglishWhat(gate({ plain_summary: card })), `[AMBER] ${card.what_it_does}`);
  assert.equal(plainEnglishWhat(gate({ plain_summary: red })), `[RED] ${red.what_it_does} ${red.business_effect}`);
  assert.match(approvalText(gate({ plain_summary: card })), /^Rick needs you to approve: \[AMBER\] Fixes/);
  assert.match(approvalText(gate({ plain_summary: card }), true), /^Still waiting\. Rick needs you to approve: \[AMBER\]/);
  assert.equal(plainEnglishWhat(gate({ pr_number: 484, roadmap_item: "income-audit-market-analysis" })), "pull request 484, income-audit-market-analysis");
});
