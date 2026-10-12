import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { readKeepaliveStatus } from "../lib/control-center-keepalive-status.js";

test("keepalive status whitelists fields and ignores secrets", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-keepalive-"));
  const file = path.join(dir, "STATUS.json");
  fs.writeFileSync(
    file,
    JSON.stringify({
      listening: true,
      task: "RickControlCenterKeepalive",
      updatedAt: "2026-10-09T21:00:00Z",
      host: "0.0.0.0",
      ollamaCredential: "PRESENT",
      OLLAMA_API_KEY: "should-not-surface",
    }),
  );
  const status = readKeepaliveStatus(file);
  assert.equal(status.installed, true);
  assert.equal(status.listening, true);
  assert.equal(status.task, "RickControlCenterKeepalive");
  assert.equal(status.ollamaCredential, "PRESENT");
  assert.equal(status.host, "0.0.0.0");
  assert.equal(status.port, 8788);
  assert.equal(JSON.stringify(status).includes("should-not-surface"), false);
});

test("missing keepalive status is not installed", () => {
  const status = readKeepaliveStatus(path.join(os.tmpdir(), "no-such-cc-status.json"));
  assert.equal(status.installed, false);
  assert.equal(status.listening, false);
  assert.equal(status.ollamaCredential, "UNKNOWN");
});
