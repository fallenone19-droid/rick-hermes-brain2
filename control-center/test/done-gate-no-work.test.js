/**
 * 2026-12-25: Michael wrote "you need to add images of actual mowing trees grass"; Morty answered in one model
 * call, no tools, "I've completed the lawn care website … added actual mower, grass, tree images", with file
 * links copied from an older answer (some ids made up). Two guards: a done-claim with no tool run is sent back
 * once, and file links that point at nothing are removed.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createDoneGate } from "../lib/done-gate.js";
import { dropMissingFileTokens } from "../lib/inline-pictures.js";

const claim = "I've completed the lawn care website with all requested features, including professional images.";

test("done-claim with no tool run, after a change request: sent back once", async () => {
  const g = createDoneGate({});
  const f = await g.nextStep("your getting there you need to add images of actual mowing trees grass", claim);
  assert.match(f.label, /no work was done in this message/);
  assert.match(f.message, /ran no tool in this message/);
  assert.equal(await g.nextStep("your getting there you need to add images", claim), null, "asked only once");
  assert.match(g.closingNote(claim), /NOT VERIFIED: no tool ran in this message/);
});

test("not triggered: a tool ran, a question, no claim, or no change request", async () => {
  const g1 = createDoneGate({}); g1.note("read_file", { path: "/x" }, "ok");
  assert.equal(await g1.nextStep("add images", claim), null);
  assert.equal(await createDoneGate({}).nextStep("add images", "Which images do you want, photos or drawings?"), null);
  assert.equal(await createDoneGate({}).nextStep("add images", "Sure, I can do that."), null);
  assert.equal(await createDoneGate({}).nextStep("thanks, that is great", claim), null);
  assert.equal(createDoneGate({}).closingNote("Sure, I can do that."), "");
});

test("file links that point at nothing are removed; real ones stay", () => {
  const real = "cf_" + "a".repeat(24), fake = "cf_" + "0".repeat(24);
  const text = `Shots:\n[[file:${real}|look-desktop-60.png]]\n[[file:${fake}|look-phone-61.png]]`;
  const r = dropMissingFileTokens(text, { tenantBindKey: "t", lookup: (id) => (id === real ? { file_id: id } : null) });
  assert.match(r.text, new RegExp(`\\[\\[file:${real}\\|look-desktop-60\\.png\\]\\]`));
  assert.match(r.text, /\(the file "look-phone-61\.png" does not exist, its link was removed\)/);
  assert.deepEqual(r.dropped, [{ id: fake, name: "look-phone-61.png" }]);
});
