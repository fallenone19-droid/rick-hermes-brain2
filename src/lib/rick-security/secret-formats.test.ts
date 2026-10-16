import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { assertPatchHasNoSecrets, scanUnifiedDiffForSecrets } from "./pr-diff-secret-scan";
import { isSecretLikeRepoPath, scanForSecrets } from "./secret-scan";

// Every fake key is built at run time, so this file itself never contains a key-shaped string.
const a = (n: number, c = "a") => c.repeat(n);
const FORMATS: Record<string, string> = {
  openai_legacy: "sk-" + a(30),
  openai_project: "sk-proj-" + a(20) + "_-" + a(20, "B"),
  anthropic: "sk-ant-api03-" + a(40, "x") + "-" + a(10, "Y"),
  openrouter: "sk-or-v1-" + a(40, "0"),
  discord_webhook: "https://discord.com/api/webhooks/" + "1".repeat(18) + "/" + a(30),
  discord_webhook_old_host: "https://discordapp.com/api/webhooks/" + "2".repeat(18) + "/" + a(30, "z"),
  discord_bot_token: "M" + a(23, "q") + "." + a(6, "w") + "." + a(27, "e"),
  github_ghp: "ghp_" + a(30),
  github_oauth: "gho_" + a(30),
  github_fine_grained: "github_pat_" + a(30, "1"),
  aws_akia: "AKIA" + "A".repeat(16),
  aws_asia: "ASIA" + "B".repeat(16),
  slack_xoxb: "xoxb-" + a(12, "1") + "-" + a(12, "2"),
  slack_xapp: "xapp-1-" + a(14, "3"),
  jwt: "eyJ" + a(12) + ".eyJ" + a(12) + "." + a(12),
  cursor_key: "key_" + "ab12".repeat(16),
  stripe: "sk_live_" + a(24),
  google: "AIza" + a(35, "G"),
  npm: "npm_" + a(36),
  huggingface: "hf_" + a(34),
  gitlab: "glpat-" + a(20),
  telegram: "123456789:AA" + a(33, "t"),
  sendgrid: "SG." + a(22) + "." + a(22),
  pem: "-----BEGIN " + "RSA PRIVATE KEY-----",
  openssh: "-----BEGIN " + "OPENSSH PRIVATE KEY-----",
  pgp: "-----BEGIN " + "PGP PRIVATE KEY BLOCK-----",
  env_line: "OPENAI_API_KEY=" + "a1b2c3d4".repeat(5),
  env_line_export_quoted: 'export DB_PASSWORD="' + "hunter2x".repeat(3) + '"',
  split_concat: '"sk-" + "proj-' + a(30) + '"',
  base64_wrapped: Buffer.from("sk-proj-" + a(40)).toString("base64"),
};

describe("secret formats the scanner must catch", () => {
  for (const [name, value] of Object.entries(FORMATS)) {
    it(`catches ${name}`, () => {
      const r = scanForSecrets(`before\n${value}\nafter\n`);
      assert.equal(r.ok, false, name);
      assert.equal(JSON.stringify(r).includes(value), false, "the key is never echoed back");
    });
    it(`blocks a diff that adds ${name}`, () => {
      const diff = `--- a/notes/x.md\n+++ b/notes/x.md\n@@ -1 +1,2 @@\n context\n+${value}\n`;
      assert.throws(() => assertPatchHasNoSecrets(diff), /^Error: SECRET_IN_DIFF:/);
    });
  }
});

describe("what must NOT be flagged", () => {
  const clean = [
    "const key = process.env.OPENAI_API_KEY;",
    "OPENAI_API_KEY=<your key here>",
    "OPENAI_API_KEY=${OPENAI_API_KEY}",
    "task-sk-" + "1234567890123456789012",
    "a plain sentence about api keys and sk- prefixes",
    "sha256 " + "0123456789abcdef".repeat(4),
    "git commit 1a2b3c4d5e6f1a2b3c4d5e6f1a2b3c4d5e6f1a2b",
  ];
  for (const text of clean) {
    it(`ignores: ${text.slice(0, 40)}`, () => assert.equal(scanForSecrets(text).ok, true));
  }
  it("a PR that REMOVES a leaked key is not blocked by it", () => {
    const diff = `--- a/x.md\n+++ b/x.md\n@@ -1,2 +1 @@\n-leaked ${FORMATS.openai_project}\n+removed\n`;
    assert.doesNotThrow(() => assertPatchHasNoSecrets(diff));
  });
  it("source files that only talk about secrets are fine; secret-bearing files are not", () => {
    for (const p of ["src/lib/rick-security/secret-scan.ts", "scripts/rick-pr-secret-scan.mts", "docs/credentials-policy.md"]) {
      assert.equal(isSecretLikeRepoPath(p), false, p);
    }
    for (const p of [".env", "config/.env.local", "certs/server.pem", "keys/id_rsa", "credentials.json", "config/secrets.yaml"]) {
      assert.equal(isSecretLikeRepoPath(p), true, p);
    }
    const diff = "--- /dev/null\n+++ b/config/.env.local\n@@ -0,0 +1 @@\n+hello\n";
    assert.equal(scanUnifiedDiffForSecrets(diff).ok, false);
  });
});

describe("the gate really calls the scan", () => {
  it("complete-auto-submit.ts runs assertPatchHasNoSecrets on the exact patch before building the packet", () => {
    const src = readFileSync(new URL("../rick-discord-human-gate/complete-auto-submit.ts", import.meta.url), "utf8");
    const call = src.indexOf("assertPatchHasNoSecrets(exactDiffText)");
    assert.ok(call > 0, "the gate must call the diff scan");
    assert.ok(call < src.indexOf("buildSupervisorReviewPacket("), "and before anything is sent to the Supervisor");
  });
});
