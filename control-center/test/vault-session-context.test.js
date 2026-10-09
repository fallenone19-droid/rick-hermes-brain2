import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadVaultSessionContext } from "../lib/vault-session-context.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vault-ctx-"));
fs.mkdirSync(path.join(dir, "02 Current State"), { recursive: true });
fs.mkdirSync(path.join(dir, "01 Human"), { recursive: true });
fs.writeFileSync(path.join(dir, "02 Current State", "Current State.md"), "built\n");
fs.writeFileSync(path.join(dir, "01 Human", "User Model.md"), "approve-only\n");
process.env.RICK_VAULT_PATH = dir;
const ctx = loadVaultSessionContext();
assert.equal(ctx.loaded, true);
assert.equal(ctx.notes.length, 2);
assert.match(ctx.notes[0].text, /built/);
assert.match(ctx.notes[1].text, /approve-only/);
console.log("VAULT_SESSION_CONTEXT_TEST=PASS");
