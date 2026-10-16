import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { WORKER_SECRETS_POLICY } from "./worker-secrets-policy";

describe("worker-secrets-policy", () => {
  it("matches Goals.md secrets preamble", () => {
    assert.match(WORKER_SECRETS_POLICY, /rick-sec-secrets/);
    assert.match(WORKER_SECRETS_POLICY, /\.env or the secret store/);
    assert.match(WORKER_SECRETS_POLICY, /Secret-scan every PR/);
    assert.match(WORKER_SECRETS_POLICY, /01 Human\/Goals\.md/);
  });
});
