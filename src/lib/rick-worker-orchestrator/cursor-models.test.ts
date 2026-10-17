import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CURSOR_CHEAP_MODEL_ID, CURSOR_PREMIUM_MODEL_ID, chooseCursorWorkerModel } from "./cursor-model";
import { fetchAccountModels, invalidModels, parseModelList, planModelCheck } from "./cursor-models";

const list = (ids: string[]) => ({ ok: true as const, models: ids.map((id) => ({ id, name: null })) });

describe("Cursor model names are checked against the account's own list", () => {
  it("reads the list in the shapes Cursor may use and never throws", async () => {
    assert.deepEqual(parseModelList({ models: [{ id: "a", displayName: "A" }, "b"] }).map((m) => m.id), ["a", "b"]);
    assert.deepEqual(parseModelList([{ id: "x" }]).map((m) => m.id), ["x"]);
    assert.deepEqual(parseModelList({ data: [{ id: "y" }] }).map((m) => m.id), ["y"]);
    assert.deepEqual(parseModelList("junk"), []);
    const bad = await fetchAccountModels({ request: async () => { throw new Error("boom"); } });
    assert.equal(bad.ok, false);
    const forbidden = await fetchAccountModels({ request: async () => ({ status: 403, json: { error: "no" } }) });
    assert.equal(forbidden.ok === false && forbidden.status, 403);
  });
  it("the models Rick uses today are both valid in the real list, and the stale name is not", () => {
    const real = ["default", "composer-2.5", "claude-opus-5-5", "claude-sonnet-5-5", "claude-sonnet-4"];
    assert.deepEqual(invalidModels([CURSOR_CHEAP_MODEL_ID, CURSOR_PREMIUM_MODEL_ID], real.map((id) => ({ id, name: null }))), []);
    assert.deepEqual(invalidModels(["claude-4-sonnet-thinking"], real.map((id) => ({ id, name: null }))), ["claude-4-sonnet-thinking"]);
  });
  it("one alert per invalid name, cleared when valid again, and a failed list call is never called 'invalid'", () => {
    const used = ["composer-2.5", "claude-opus-5-5"];
    const first = planModelCheck({ used, result: list(["composer-2.5"]), alerted: {} });
    assert.deepEqual(first.invalid, ["claude-opus-5-5"]);
    assert.match(String(first.alert), /'claude-opus-5-5' is not a model your account can use/);
    const again = planModelCheck({ used, result: list(["composer-2.5"]), alerted: { "claude-opus-5-5": true } });
    assert.equal(again.alert, null, "told once");
    const fixed = planModelCheck({ used, result: list(["composer-2.5", "claude-opus-5-5"]), alerted: { "claude-opus-5-5": true } });
    assert.deepEqual(fixed.recovered, ["claude-opus-5-5"]);
    assert.equal(fixed.alert, null);
    const down = planModelCheck({ used, result: { ok: false, status: 0, detail: "network" }, alerted: {} });
    assert.equal(down.alert, null);
    assert.deepEqual(down.invalid, []);
  });
});

describe("premium only on a task's next try after an Inspector fail; first tries stay on composer-2.5", () => {
  const base = { roadmapItem: "michael-income-x", title: "make a book", priorFailures: 0 };
  it("first try: composer-2.5, even for an old 'core loop' marker or after other failures", () => {
    assert.equal(chooseCursorWorkerModel({ ...base }).id, CURSOR_CHEAP_MODEL_ID);
    assert.equal(chooseCursorWorkerModel({ ...base, roadmapItem: "loop-x" }).id, CURSOR_CHEAP_MODEL_ID);
    assert.equal(chooseCursorWorkerModel({ ...base, priorFailures: 3 }).id, CURSOR_CHEAP_MODEL_ID, "a timeout or launch failure does not buy premium");
  });
  it("after the Inspector sent it back once: the premium model; if Cursor refuses it, back to composer", () => {
    const retry = chooseCursorWorkerModel({ ...base, qualityRedos: 1 });
    assert.equal(retry.id, CURSOR_PREMIUM_MODEL_ID);
    assert.equal(retry.reason, "retry");
    assert.equal(chooseCursorWorkerModel({ ...base, qualityRedos: 1, premiumRefused: true }).id, CURSOR_CHEAP_MODEL_ID);
  });
  it("the premium id is not the stale one", () => {
    assert.notEqual(CURSOR_PREMIUM_MODEL_ID, "claude-4-sonnet-thinking");
  });
});
