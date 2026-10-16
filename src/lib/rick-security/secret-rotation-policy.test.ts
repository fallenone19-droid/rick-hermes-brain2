import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_PROVIDER_KEY_ROTATION_DAYS,
  exposureRotationResponse,
  SECRET_ROTATION_CADENCES,
} from "./secret-rotation-policy";

describe("secret-rotation-policy", () => {
  it("defines cadences with immediate exposure rotation", () => {
    assert.ok(DEFAULT_PROVIDER_KEY_ROTATION_DAYS >= 30);
    assert.ok(SECRET_ROTATION_CADENCES.length >= 2);
    for (const row of SECRET_ROTATION_CADENCES) {
      assert.equal(row.immediateOnSuspectedExposure, true);
      assert.ok(row.intervalDays > 0);
    }
  });

  it("exposure response requires human ops", () => {
    const resp = exposureRotationResponse("scan found openai_key in diff");
    assert.equal(resp.rotateImmediately, true);
    assert.equal(resp.humanOpsRequired, true);
    assert.match(resp.detail, /openai_key/);
  });
});
