// The public half of Michael's Inspector-override key, pinned on main. The doctor accepts an override only when
// its signature checks against this file, so the file must hold one real Ed25519 PUBLIC key and nothing private.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { createPublicKey } from "node:crypto";
import { OVERRIDE_PUBLIC_KEY_REL, pinnedOverridePublicKey } from "./override";

const file = path.resolve(import.meta.dirname, "..", "..", "..", OVERRIDE_PUBLIC_KEY_REL);

test("the pinned override key is one Ed25519 public key, and the file holds nothing else", () => {
  const raw = fs.readFileSync(file, "utf8");
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  assert.deepEqual(Object.keys(parsed), ["publicKeyPem"]);
  const pem = String(parsed.publicKeyPem);
  assert.match(pem, /^-----BEGIN PUBLIC KEY-----\n[A-Za-z0-9+/=\n]+-----END PUBLIC KEY-----\n$/);
  assert.doesNotMatch(raw, /PRIVATE/i);
  const key = createPublicKey(pem);
  assert.equal(key.type, "public");
  assert.equal(key.asymmetricKeyType, "ed25519");
});

test("the doctor's own reader returns this exact key once the file is on origin/main, and nothing before that", () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "ovr-pin-"));
  const sh = (...a: string[]) => execFileSync("git", ["-C", repo, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  try {
    sh("init", "-q", "-b", "main");
    sh("config", "user.email", "t@t");
    sh("config", "user.name", "t");
    fs.writeFileSync(path.join(repo, "a.txt"), "one\n");
    sh("add", ".");
    sh("commit", "-q", "-m", "main before the key");
    sh("update-ref", "refs/remotes/origin/main", "HEAD");
    assert.equal(pinnedOverridePublicKey(repo), null); // as main is today: no key, so no override is accepted
    fs.mkdirSync(path.join(repo, path.dirname(OVERRIDE_PUBLIC_KEY_REL)), { recursive: true });
    fs.copyFileSync(file, path.join(repo, OVERRIDE_PUBLIC_KEY_REL));
    sh("add", ".");
    sh("commit", "-q", "-m", "the key");
    assert.equal(pinnedOverridePublicKey(repo), null); // on a branch only: still not accepted
    sh("update-ref", "refs/remotes/origin/main", "HEAD");
    const pem = pinnedOverridePublicKey(repo);
    assert.equal(pem, JSON.parse(fs.readFileSync(file, "utf8")).publicKeyPem);
    assert.equal(createPublicKey(String(pem)).asymmetricKeyType, "ed25519");
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});
