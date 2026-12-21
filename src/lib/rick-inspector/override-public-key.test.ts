// The public half of Michael's Inspector-override key, pinned on main. The doctor accepts an override only when
// its signature checks against this file, so the file must hold one real Ed25519 PUBLIC key and nothing private.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createPublicKey } from "node:crypto";
import { OVERRIDE_PUBLIC_KEY_REL } from "./override";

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
