// Secret values are blanked out of tool results before they go to the model provider.
import { test } from "node:test";
import assert from "node:assert/strict";
import { REMOVED, isSecretFilePath, looksLikeKeyMaterial, scrubSecrets } from "../lib/secret-scrub.js";
import { classifySensitivity } from "../lib/task-command.js";

const FAKE = ["sk", "abcdefghijklmnop1234567890"].join("-"); // built here so no key-shaped text sits in the repo

test("the value of a secret environment variable is removed wherever it appears", () => {
  const env = { OLLAMA_API_KEY: "value-of-the-ollama-key", PATH: "/usr/bin", SHORT_TOKEN: "abc" };
  const out = scrubSecrets("auth: Bearer value-of-the-ollama-key and again value-of-the-ollama-key in /usr/bin", env);
  assert.equal(out, `auth: Bearer ${REMOVED} and again ${REMOVED} in /usr/bin`);
});

test("a NAME=value line with a secret name loses its value, the way hermes.env prints", () => {
  const text = 'API_KEY=supersecret\nexport DISCORD_BOT_TOKEN="abc.def"\nPORT=8787\n# a comment\nSMTP_PASSWORD: hunter2\nNAME=Rick';
  const out = scrubSecrets(text, {});
  assert.doesNotMatch(out, /supersecret|abc\.def|hunter2/);
  assert.match(out, /^API_KEY=\[secret removed\]$/m);
  assert.match(out, /^export DISCORD_BOT_TOKEN="\[secret removed\]"$/m);
  assert.match(out, /^PORT=8787$/m);
  assert.match(out, /^NAME=Rick$/m);
});

test("well-known key shapes are removed even with no name beside them", () => {
  const pem = "-----BEGIN OPENSSH PRIVATE KEY-----\nAAAAB3Nza\n-----END OPENSSH PRIVATE KEY-----";
  const out = scrubSecrets(`found ${FAKE} in a log\n${pem}\ndone`, {});
  assert.equal(out, `found ${REMOVED} in a log\n${REMOVED}\ndone`);
});

test("ordinary text is left exactly as it was", () => {
  const text = "exit 0\n--- stdout ---\nkey findings: 3 files changed\npassword policy looks fine\n";
  assert.equal(scrubSecrets(text, { HOME: "/home/x" }), text);
});

test("secret file names are recognised; ordinary names are not", () => {
  for (const p of ["/x/hermes.env", "C:\\Users\\a\\hermes\\.env", "app/.env.local", "/home/a/.ssh/id_ed25519", "certs/server.pem", "tls/site.key"]) assert.equal(isSecretFilePath(p), true, p);
  for (const p of ["/x/environment.md", "src/env.js", "notes/keys.txt", "README.md"]) assert.equal(isSecretFilePath(p), false, p);
});

test("a real key pasted into chat is refused as key material; the words alone are not", () => {
  assert.equal(looksLikeKeyMaterial(`here is my key ${FAKE}`), true);
  assert.equal(classifySensitivity(`save this for later: ${FAKE}`).reason, "key_material");
  assert.equal(looksLikeKeyMaterial("crack the password hash on the training box"), false);
  assert.notEqual(classifySensitivity("where do I put my api key?").reason, "key_material");
});
