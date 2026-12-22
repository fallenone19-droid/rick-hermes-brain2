/**
 * Rick's chat context carries the CURRENT setup (approvals in the app, not Discord). A retired fact must not come back,
 * and the context must really include the lines (the real context builder is called).
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDb, runMigrations } from "../lib/db.js";
import { buildContextSystem } from "../lib/rick-chat.js";
import { CURRENT_SETUP_LINES, RETIRED_FACT_PATTERNS, CURRENT_SETUP_UPDATED } from "../lib/rick-current-setup.js";

describe("Rick's current setup in his chat context", () => {
  let dir;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-setup-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    closeDb();
    runMigrations();
  });
  afterEach(() => {
    closeDb();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("the real context builder includes every current-setup line, near the top", () => {
    const ctx = buildContextSystem();
    for (const line of CURRENT_SETUP_LINES) assert.ok(ctx.includes(line), line.slice(0, 50));
    assert.ok(ctx.indexOf("CURRENT SETUP") < 600, "before the long state dump");
    assert.match(ctx, /APPROVALS: there are no pull-request gates any more/);
    assert.match(ctx, /LANDING: .*self-edit guard/);
    assert.match(ctx, /Discord is retired for approvals/);
  });

  it("no line describes Discord as where approvals go; the retired patterns never match the current lines", () => {
    for (const line of CURRENT_SETUP_LINES) for (const re of RETIRED_FACT_PATTERNS) assert.doesNotMatch(line, re, `${re} in: ${line.slice(0, 60)}`);
    // the only Discord mention says it is retired
    const discord = CURRENT_SETUP_LINES.filter((l) => /discord/i.test(l));
    assert.equal(discord.length, 1);
    assert.match(discord[0], /retired/);
  });

  it("the setup facts match what is true now (routing, inspector, ladder), and carry a date", () => {
    const all = CURRENT_SETUP_LINES.join("\n");
    assert.match(all, /Gemini 4 Argon/);
    assert.match(all, /GPT-5\.6 Sol/);
    assert.match(all, /3 tries/);
    for (const line of CURRENT_SETUP_LINES) for (const re of RETIRED_FACT_PATTERNS) assert.doesNotMatch(line, re);
    assert.match(all, /TRUST LADDER \(Level 1\)/);
    assert.match(all, /glm-5\.3-flash/);
    assert.match(all, /image|vision/i);
    assert.match(CURRENT_SETUP_UPDATED, /^\d{4}-\d\d-\d\d$/);
  });

  it("the retired patterns do catch the old wrong sentence", () => {
    assert.ok(RETIRED_FACT_PATTERNS.some((re) => re.test("Approvals go to Discord #ricks-approvals.")));
    assert.ok(RETIRED_FACT_PATTERNS.some((re) => re.test("post it in ricks-approvals")));
  });
});
