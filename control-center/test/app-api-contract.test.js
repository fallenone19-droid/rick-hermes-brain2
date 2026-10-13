import test from "node:test";
import assert from "node:assert/strict";
import { homePayload, approvalCards, updateOffer } from "../lib/app-api.js";

function assertString(value, name) {
  assert.equal(typeof value, "string", name);
  assert.ok(value.length > 0, name);
}

test("home matches the installed app schema", () => {
  const home = homePayload({ HERMES_HOME: "/tmp/rick-no-such-hermes" });
  assert.equal(typeof home.version, "number");
  for (const key of ["worker", "nextTask", "lastLand", "invariant"]) assertString(home[key], key);
  assert.equal(home.worker.includes("null"), false);
});

test("approval cards are strings even when a gate field is missing", () => {
  const cards = approvalCards({
    HERMES_HOME: "/tmp/rick-no-such-hermes",
    RICK_DISCORD_HUMAN_GATE_DIR: "/tmp/rick-no-such-gates",
  });
  assert.ok(Array.isArray(cards));
  for (const card of cards) {
    assertString(card.gateId, "gateId");
    assertString(card.title, "title");
    assert.equal(typeof card.body, "string");
    assert.equal(typeof card.status, "string");
    assert.equal(typeof card.taskName, "string");
    assert.equal(typeof card.replacesEarlier, "boolean");
    assert.equal(typeof card.canDecide, "boolean");
  }
});

test("update offer stays false without a newer apk", () => {
  const offer = updateOffer(1, { RICK_APP_RELEASE_DIR: "/tmp/rick-no-such-apk" });
  assert.equal(offer.updateAvailable, false);
  assert.equal(typeof offer.version, "number");
});
