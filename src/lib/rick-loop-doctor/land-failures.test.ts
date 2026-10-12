import assert from "node:assert/strict";
import test from "node:test";
import { trackLandFailures, unlandedFromLandLines } from "./decide";

test("one alert on the second failed land pass in a row", () => {
  const fail = [{ key: "530", reason: "EACCES" }];
  const first = trackLandFailures({}, fail);
  assert.deepEqual(first.alerts, []);
  const second = trackLandFailures(first.counts, fail);
  assert.deepEqual(second.alerts, fail);
  const third = trackLandFailures(second.counts, fail);
  assert.deepEqual(third.alerts, []);
});

test("a pass without the failure resets the count", () => {
  const fail = [{ key: "530", reason: "EACCES" }];
  const first = trackLandFailures({}, fail);
  const clean = trackLandFailures(first.counts, []);
  assert.deepEqual(clean.counts, {});
  assert.deepEqual(trackLandFailures(clean.counts, fail).alerts, []);
});

test("reads unlanded gates from the land step's lines", () => {
  assert.deepEqual(
    unlandedFromLandLines([
      "Landed pull request 529 from gate dhg_ef0409a091125c2f.",
      "Pull request 530 stayed unmerged (STALE_BASE_ADVANCED).",
      "Could not queue the merge wake for dhg_caa815b4b2e31d60.",
    ]),
    [
      { key: "530", reason: "STALE_BASE_ADVANCED" },
      { key: "dhg_caa815b4b2e31d60", reason: "MERGE_WAKE_NOT_QUEUED" },
    ],
  );
});
