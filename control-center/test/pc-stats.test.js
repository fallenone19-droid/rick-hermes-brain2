import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { interopSockets, parseWindowsMemory } from "../lib/pc-stats.js";

describe("PC memory reading", () => {
  it("parses the Windows answer", () => {
    assert.deepEqual(parseWindowsMemory("33478736 17442724\r\n"), { totalGb: 31.9, usedGb: 15.3, usedPct: 48 });
    assert.equal(parseWindowsMemory("garbage"), null);
  });

  it("falls back to another live WSL socket when the server's own socket is gone", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "wsl-"));
    try {
      for (const [name, t] of [["10_interop", 1000], ["20_interop", 3000], ["30_interop", 2000]]) {
        writeFileSync(path.join(dir, name), "");
        utimesSync(path.join(dir, name), t, t);
      }
      writeFileSync(path.join(dir, "notes.txt"), "");
      // the server was started from a terminal whose socket no longer exists
      const gone = interopSockets({ WSL_INTEROP: path.join(dir, "99_interop") }, dir);
      assert.deepEqual(gone.map((p) => path.basename(p)), ["20_interop", "30_interop", "10_interop"], "newest live socket first, dead one skipped");
      // its own socket is tried first when it is still alive
      const own = interopSockets({ WSL_INTEROP: path.join(dir, "10_interop") }, dir);
      assert.equal(path.basename(own[0]), "10_interop");
      assert.equal(interopSockets({}, path.join(dir, "missing")).length, 0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
