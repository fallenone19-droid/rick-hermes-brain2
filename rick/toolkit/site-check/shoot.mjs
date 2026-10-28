// Opens each page of a site in a real headless browser at a phone and a desktop width, saves a full-page screenshot of each, and prints what a visitor would run into as JSON:
// sideways scroll, the smallest text, controls too small to tap, console errors, requests that failed. Run by scripts/rick-site-check.mts from THIS folder (it needs this folder's node_modules).
//   node shoot.mjs '{"base":"http://127.0.0.1:8123","pages":["index.html"],"out":"/tmp/shots","widths":[[390,844],[1280,800]]}'
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const args = JSON.parse(process.argv[2] ?? "{}");
fs.mkdirSync(args.out, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
const results = [];

// Fills the first form with test values and presses its submit button, but only when the form stays on this site. A disabled button (a demo form) is not a problem; a submit that goes nowhere or lands on an error is.
async function checkForm(page, base, out) {
  const forms = await page.$$("form");
  out.forms = forms.length;
  if (!forms.length) return;
  const f = forms[0];
  const action = (await f.getAttribute("action")) ?? "";
  if (action && new URL(action, page.url()).origin !== new URL(base).origin) { out.problems.push("the form posts to another site, so it was not submitted"); return; }
  for (const el of await f.$$("input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=file]), textarea, select")) {
    const tag = await el.evaluate((e) => e.tagName);
    const type = ((await el.getAttribute("type")) ?? "text").toLowerCase();
    try {
      if (tag === "SELECT") await el.selectOption({ index: 1 }).catch(() => el.selectOption({ index: 0 }));
      else if (type === "checkbox" || type === "radio") await el.check();
      else if (type === "email") await el.fill("test@example.com");
      else if (type === "tel") await el.fill("5555550100");
      else if (type === "number") await el.fill("3");
      else if (type === "date") await el.fill("2030-01-15");
      else if (type === "url") await el.fill(`${base}/`);
      else await el.fill("Test entry");
    } catch { /* a field that cannot be filled shows up as a failed submit below */ }
  }
  const submit = await f.$("button[type=submit], input[type=submit], button:not([type])");
  if (!submit) { out.problems.push("the form has no submit button"); return; }
  if (await submit.isDisabled()) return;
  const before = page.url();
  const [resp] = await Promise.all([page.waitForNavigation({ timeout: 5000 }).catch(() => null), submit.click({ timeout: 5000 }).catch(() => null)]);
  if (!resp) out.problems.push(`pressing submit did nothing (still on ${new URL(before).pathname})`);
  else if (resp.status() >= 400) out.problems.push(`submitting led to a ${resp.status()} page`);
  else out.submitted = 1;
}

try {
  for (const rel of args.pages) {
    for (const [width, height] of args.widths) {
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
      const page = await context.newPage();
      const consoleErrors = [];
      const failedRequests = [];
      page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
      page.on("pageerror", (e) => consoleErrors.push(String(e.message || e)));
      page.on("response", (r) => { if (r.status() >= 400) failedRequests.push(`${r.status()} ${r.url()}`); });
      page.on("requestfailed", (r) => failedRequests.push(`failed ${r.url()}: ${r.failure()?.errorText ?? ""}`));
      await page.goto(`${args.base}/${rel}`, { waitUntil: "networkidle", timeout: 30000 });
      const facts = await page.evaluate(() => {
        const visible = (el) => {
          const s = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0 && r.width > 0 && r.height > 0;
        };
        let smallest = Infinity;
        for (const el of document.body.querySelectorAll("*")) {
          if (["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(el.tagName)) continue;
          const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 0);
          if (!hasText || !visible(el)) continue;
          const px = parseFloat(getComputedStyle(el).fontSize);
          if (px > 0 && px < smallest) smallest = px;
        }
        const taps = [...document.querySelectorAll('button, input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea, [role=button], nav a, header a, a.btn, a.button')].filter((el) => {
          if (!visible(el)) return false;
          const r = el.getBoundingClientRect();
          return r.height < 43.5;
        }).length;
        return {
          overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
          smallestTextPx: Number.isFinite(smallest) ? Math.round(smallest * 10) / 10 : 0,
          smallTapTargets: taps,
          h1Text: (document.querySelector("h1")?.textContent ?? "").replace(/\s+/g, " ").trim(),
        };
      });
      const shot = path.join(args.out, `${rel.replace(/[^A-Za-z0-9]+/g, "-").replace(/-+$/, "")}-${width}.png`);
      await page.screenshot({ path: shot, fullPage: true });
      const formCheck = { forms: 0, submitted: 0, problems: [] };
      if (width >= 1000) await checkForm(page, args.base, formCheck);
      results.push({ page: rel, width, ...facts, consoleErrors, failedRequests, screenshot: shot, formCheck });
      await context.close();
    }
  }
} finally {
  await browser.close();
}
console.log(JSON.stringify(results));
