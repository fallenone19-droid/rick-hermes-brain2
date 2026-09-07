import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { httpRequest } from "./helpers.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("first-run", () => {
  it("fresh install shows setup wizard without manual .env", async () => {
    const dataDir = mkdtempSync(path.join(tmpdir(), "cd-firstrun-"));
    const port = 4100 + Math.floor(Math.random() * 200);
    const child = spawn(process.execPath, ["--no-warnings", "server.js"], {
      cwd: ROOT,
      env: {
        ...process.env,
        PORT: String(port),
        HOST: "127.0.0.1",
        CONTROL_DECK_DATA_DIR: dataDir,
        LICENSE_BYPASS: "false",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const base = `http://127.0.0.1:${port}`;
    try {
      let ready = false;
      for (let i = 0; i < 40; i++) {
        try {
          const res = await httpRequest(base, "GET", "/setup");
          if (res.status === 200) {
            ready = true;
            assert.match(res.body, /First-run setup/i);
            assert.match(res.body, /Dashboard password/i);
            break;
          }
        } catch {
          /* retry */
        }
        await new Promise((r) => setTimeout(r, 100));
      }
      assert.equal(ready, true);

      // Complete setup via POST
      const body = new URLSearchParams({
        password: "secure-pass-12x",
        password2: "secure-pass-12x",
        app_url: base,
        business_name: "Test Co",
        license_mode: "OWNER",
        rick_enabled: "1",
        seed_sample: "1",
      }).toString();
      const setup = await httpRequest(base, "POST", "/setup", {
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      });
      assert.equal(setup.status, 200);
      assert.match(setup.body, /Setup complete|CONTROL_DECK_ANALYTICS_TOKEN=/);

      // Unconfigured redirect worked earlier; now login page available
      const login = await httpRequest(base, "GET", "/login");
      assert.equal(login.status, 200);
    } finally {
      child.kill("SIGTERM");
      await new Promise((r) => setTimeout(r, 100));
      try {
        child.kill("SIGKILL");
      } catch {
        /* */
      }
      rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
