import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("phone approve tap", () => {
  it("loads the menu from a file the content policy allows", () => {
    const layout = fs.readFileSync(path.join(root, "lib/modern-home.js"), "utf8");
    const script = fs.readFileSync(path.join(root, "public/nav-toggle.js"), "utf8");
    assert.match(layout, /src="\/nav-toggle.js"/);
    assert.doesNotMatch(layout, /getElementById\('nav-toggle'\)/);
    assert.match(script, /nav-toggle/);
    assert.match(script, /sidebar/);
  });

  it("keeps the Approve button a full-size tap target on the phone screen", () => {
    const css = fs.readFileSync(path.join(root, "public/inner.css"), "utf8");
    assert.match(css, /form\[action="\/approvals\/discord-gate"\] button/);
    assert.match(css, /min-height:\s*44px/);
  });
});
