import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withTestServer, httpRequest, login } from "./helpers.js";
import { SHARED_SHELL_PAGES, usesSharedShell } from "../lib/layout.js";
import { NAV_GROUPS } from "../lib/nav.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("Command Center Phase 2: shared shell for the inner pages", () => {
  it("lists the migrated pages and their children", () => {
    assert.deepEqual(SHARED_SHELL_PAGES, ["/approvals", "/multi-ai", "/tasks", "/health", "/workers", "/logs", "/settings"]);
    assert.equal(usesSharedShell("/tasks/command"), true);
    assert.equal(usesSharedShell("/multi-ai/agents/scout"), true);
    assert.equal(usesSharedShell("/roadmap"), false);
    assert.equal(usesSharedShell("/settingsx"), false);
  });

  it("migrated pages load home.css + inner.css + theme.css, never styles.css, and share Home's Mission status", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const home = await httpRequest(base, "GET", "/", { headers: { cookie } });
      const status = (html) => (html.match(/<section class="status"[\s\S]*?<\/section>/) || [""])[0].replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/[0-9.]+%?|—/g, "N"); // live numbers move between two requests; the labels and the verdict must match
      for (const p of ["/approvals", "/multi-ai", "/tasks", "/health", "/workers", "/logs", "/settings"]) {
        const page = await httpRequest(base, "GET", p, { headers: { cookie } });
        assert.equal(page.status, 200, p);
        assert.match(page.body, /href="\/home\.css"/, p);
        assert.match(page.body, /href="\/inner\.css"/, p);
        assert.match(page.body, /href="\/theme\.css"/, p);
        assert.doesNotMatch(page.body, /href="\/styles\.css"/, p);
        assert.match(page.body, /<main class="content inner">/, p);
        assert.doesNotMatch(page.body, /style="/, `${p} has an inline style (the page security policy blocks it)`);
        assert.match(page.body, /Mission status/, p);
        assert.doesNotMatch(status(page.body), /NO DATA|UNKNOWN|unknown-commit/i, `${p}: Mission status must not show NO DATA / UNKNOWN`);
        assert.equal(status(page.body), status(home.body), `${p}: Mission status must match Home`);
      }
    });
  });

  it("pages not yet migrated keep the old shell", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/roadmap", { headers: { cookie } });
      assert.match(page.body, /href="\/styles\.css"/);
    });
  });

  it("the nav no longer lists the same page twice", () => {
    const seen = new Map();
    const dupes = [];
    for (const g of NAV_GROUPS.filter((x) => x.id !== "business")) {
      for (const item of g.items) {
        if (seen.has(item.href)) dupes.push(`${item.href}: ${seen.get(item.href)} / ${item.label}`);
        else seen.set(item.href, item.label);
      }
    }
    assert.deepEqual(dupes, []);
    const labels = NAV_GROUPS.flatMap((g) => g.items.map((i) => i.label));
    assert.equal(labels.filter((l) => l === "Settings").length, 1);
  });

  it("inner.css uses theme colours only: no !important, no hard-coded hex colours", () => {
    const css = readFileSync(path.join(ROOT, "public/inner.css"), "utf8");
    assert.equal((css.match(/!important/g) || []).length, 0);
    assert.equal((css.match(/#[0-9a-fA-F]{3,8}\b/g) || []).length, 0, "colours must come from the theme variables");
  });
});
