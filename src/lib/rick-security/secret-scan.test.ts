import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isSecretLikeRepoPath,
  scanFileSnippetForSecrets,
  scanForSecrets,
} from "./secret-scan";

describe("secret-scan", () => {
  it("detects high-confidence tokens without returning them", () => {
    const openai = "sk-" + "a".repeat(24);
    const leaked = scanForSecrets(`token ${openai}`);
    assert.equal(leaked.ok, false);
    assert.deepEqual(leaked.findings.map((row) => row.name), ["openai_key"]);
    assert.equal(JSON.stringify(leaked).includes(openai), false);
  });

  it("flags secret-like repo paths", () => {
    assert.equal(isSecretLikeRepoPath(".env"), true);
    assert.equal(isSecretLikeRepoPath("src/foo.ts"), false);
  });

  it("combines path and content checks", () => {
    const bad = scanFileSnippetForSecrets("config/.env.local", "OPENAI_API_KEY=placeholder");
    assert.equal(bad.ok, false);
    assert.ok(bad.findings.some((f) => f.name === "secret_like_path"));
  });
});
