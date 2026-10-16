import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractAddedDiffLines,
  formatSecretGateError,
  scanUnifiedDiffForSecrets,
} from "./pr-diff-secret-scan";

describe("pr-diff-secret-scan", () => {
  it("scans only added diff lines", () => {
    const openai = "sk-" + "b".repeat(24);
    const diff = [
      "--- a/src/foo.ts",
      "+++ b/src/foo.ts",
      "@@ -1 +1 @@",
      "-const ok = true;",
      `+const leak = "${openai}";`,
    ].join("\n");
    assert.equal(extractAddedDiffLines(diff).includes(openai), true);
    const scan = scanUnifiedDiffForSecrets(diff);
    assert.equal(scan.ok, false);
    assert.ok(scan.findings.some((f) => f.name === "openai_key"));
  });

  it("flags secret-like paths in diff headers", () => {
    const diff = ["--- a/.env", "+++ b/.env", "@@", "+FOO=bar"].join("\n");
    const scan = scanUnifiedDiffForSecrets(diff);
    assert.equal(scan.ok, false);
    assert.ok(scan.secretLikePaths.includes(".env"));
  });

  it("formats gate errors without leaking content", () => {
    const err = formatSecretGateError({
      ok: false,
      findings: [{ name: "openai_key" }],
      secretLikePaths: [],
    });
    assert.equal(err, "SECRET_IN_DIFF:openai_key");
  });
});
