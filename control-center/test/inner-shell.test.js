import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withTestServer, httpRequest, login } from "./helpers.js";
import { NAV_GROUPS } from "../lib/nav.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Every page a signed-in person can open from the nav, plus the ones linked from other pages.
const PAGES = [...new Set([...NAV_GROUPS.flatMap((g) => g.items.map((i) => i.href)), "/ops", "/audits", "/chat"])];

describe("Command Center Phase 2: one shell and one stylesheet pair for every page", () => {
  it("every signed-in page loads home.css + inner.css + theme.css, never styles.css, and shares Home's Mission status", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      // The server reads its slow sources in the background; the very first page can come before the first snapshot.
      let home = await httpRequest(base, "GET", "/", { headers: { cookie } });
      for (let i = 0; i < 40 && /Partly known/.test(home.body); i++) {
        await new Promise((r) => setTimeout(r, 250));
        home = await httpRequest(base, "GET", "/", { headers: { cookie } });
      }
      const status = (html) => (html.match(/<section class="status"[\s\S]*?<\/section>/) || [""])[0].replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/[0-9.]+%?|—/g, "N"); // live numbers move between two requests; the labels and the verdict must match
      for (const p of PAGES.filter((x) => x !== "/")) {
        const page = await httpRequest(base, "GET", p, { headers: { cookie } });
        assert.equal(page.status, 200, p);
        assert.match(page.body, /href="\/home\.css"/, p);
        assert.match(page.body, /href="\/inner\.css"/, p);
        assert.match(page.body, /href="\/theme\.css"/, p);
        assert.doesNotMatch(page.body, /href="\/styles\.css"/, p);
        // the chat page also asks for the full width (inner-wide); every other page is the normal inner width
        assert.match(page.body, p === "/chat" ? /<main class="content inner inner-wide">/ : /<main class="content inner">/, p);
        assert.doesNotMatch(page.body, /style="/, `${p} has an inline style (the page security policy blocks it)`);
        assert.doesNotMatch(page.body, /lab-header|lab-bg-|lab-fg-|lab-mount|exact-ref-v\d|control-center-scene|class="app-shell/, `${p} still carries old lab decoration`);
        assert.match(page.body, /Mission status/, p);
        assert.doesNotMatch(status(page.body), /NO DATA|UNKNOWN|unknown-commit/i, `${p}: Mission status must not show NO DATA / UNKNOWN`);
        assert.equal(status(page.body), status(home.body), `${p}: Mission status must match Home`);
      }
    });
  });

  it("the sign-in page uses the same stylesheets and shows no menu", async () => {
    await withTestServer(async ({ base }) => {
      const page = await httpRequest(base, "GET", "/login");
      assert.equal(page.status, 200);
      assert.match(page.body, /href="\/home\.css"/);
      assert.match(page.body, /href="\/inner\.css"/);
      assert.doesNotMatch(page.body, /styles\.css/);
      assert.match(page.body, /auth-shell/);
      assert.doesNotMatch(page.body, /id="sidebar"/);
      assert.doesNotMatch(page.body, /style="/);
    });
  });

  it("the old stylesheet and the lab decoration code are gone", async () => {
    assert.equal(existsSync(path.join(ROOT, "public/styles.css")), false);
    const art = await import("../lib/art.js");
    assert.equal(art.labDecorHtml, undefined);
    assert.equal(art.referenceOverlayHtml, undefined);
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

  it("no stylesheet or page-building code uses !important, and inner.css uses theme colours only", () => {
    for (const f of ["public/home.css", "public/inner.css", "lib/art.js", "lib/layout.js", "lib/modern-home.js"]) {
      assert.equal((readFileSync(path.join(ROOT, f), "utf8").match(/!important/g) || []).length, 0, f);
    }
    const css = readFileSync(path.join(ROOT, "public/inner.css"), "utf8");
    assert.equal((css.match(/#[0-9a-fA-F]{3,8}\b/g) || []).length, 0, "colours must come from the theme variables");
  });
});
