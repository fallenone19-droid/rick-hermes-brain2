import assert from "node:assert/strict";
import test from "node:test";
import { analyzePage } from "./analyze";
import { gradeSite, type BrowserFacts, type LighthouseScores, type SiteCheck } from "./grade";

const WORDS = Array.from({ length: 130 }, (_, i) => `word${i}`).join(" ");
const html = (body = "", title = "A fine page title here", desc = "A description of the page that is long enough to be a real description.") => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><meta name="description" content="${desc}"></head><body><h1>Heading</h1><p>${WORDS}</p>${body}</body></html>`;
const shot = (page: string, width: number, o: Partial<BrowserFacts> = {}): BrowserFacts => ({ page, width, overflowX: false, smallestTextPx: 16, smallTapTargets: 0, consoleErrors: [], failedRequests: [], screenshot: `/tmp/${page}-${width}.png`, h1Text: "Heading", formCheck: { forms: 0, submitted: 0, problems: [] }, ...o });
const lh = (page: string, form: "mobile" | "desktop", o: Partial<LighthouseScores> = {}): LighthouseScores => ({ page, form, performance: 99, accessibility: 100, bestPractices: 100, seo: 100, totalBytes: 40_000, lcpMs: 800, cls: 0, tbtMs: 0, contrastFailures: 0, ...o });
const good = (): SiteCheck => ({ pages: [analyzePage("index.html", html())], broken: [], browser: [shot("index.html", 390), shot("index.html", 1280)], lighthouse: [lh("index.html", "mobile"), lh("index.html", "desktop")], externalActions: [] });
const status = (c: SiteCheck, id: string) => gradeSite(c).lines.find((l) => l.id === id)!;

test("a clean site grades A-ready: every tool line passes, and the two lines a tool cannot judge are handed to the Inspector, never passed", () => {
  const g = gradeSite(good());
  assert.equal(g.grade, "A-ready");
  assert.deepEqual(g.lines.filter((l) => l.status === "review").map((l) => l.id), ["MUST 1", "A 8"]);
  assert.deepEqual(g.misses, []);
});

test("MUST 2: placeholder copy or a thin home page fails with the exact page", () => {
  const c = good();
  c.pages = [analyzePage("index.html", html(`<p>${["lorem", "ipsum dolor sit amet"].join(" ")}</p>`))];
  assert.match(status(c, "MUST 2").evidence, /placeholder text in index\.html: lorem ipsum/);
  const thin = good();
  thin.pages = [analyzePage("index.html", "<!doctype html><html lang='en'><head><title>A fine page title here</title></head><body><h1>Hi</h1><p>Few words.</p></body></html>")];
  assert.match(status(thin, "MUST 2").evidence, /index\.html: 8 words, at least 120 expected/);
  assert.equal(gradeSite(thin).grade, "FAIL");
});

test("MUST 3: a missing screenshot, sideways scroll on a phone, text under 16px, or a control under 44px fails; a desktop-only overflow does not", () => {
  const noDesktop = good();
  noDesktop.browser = [shot("index.html", 390)];
  assert.match(status(noDesktop, "MUST 3").evidence, /no phone and desktop screenshot of index\.html/);
  const side = good();
  side.browser = [shot("index.html", 390, { overflowX: true }), shot("index.html", 1280)];
  assert.match(status(side, "MUST 3").evidence, /index\.html scrolls sideways on a phone/);
  const tiny = good();
  tiny.browser = [shot("index.html", 390, { smallestTextPx: 9 }), shot("index.html", 1280)];
  assert.match(status(tiny, "MUST 3").evidence, /text too small \(index\.html at 390px: 9px\)/);
  const tap = good();
  tap.browser = [shot("index.html", 390, { smallTapTargets: 3 }), shot("index.html", 1280)];
  assert.match(status(tap, "MUST 3").evidence, /3 control\(s\) under 44px/);
  const wide = good();
  wide.browser = [shot("index.html", 390), shot("index.html", 1280, { overflowX: true })];
  assert.equal(status(wide, "MUST 3").status, "pass");
  assert.equal(status({ ...good(), browser: null }, "MUST 3").status, "fail");
  const small = good();
  small.browser = [shot("index.html", 390, { smallestTextPx: 15.2 }), shot("index.html", 1280)];
  assert.match(status(small, "MUST 3").evidence, /text too small \(index\.html at 390px: 15\.2px\)/);
});

test("MUST 4: nothing unmeasured passes: no browser, no Lighthouse (contrast), a contrast failure, or a form that does nothing or leads to an error", () => {
  assert.match(status({ ...good(), browser: null }, "MUST 4").evidence, /the browser did not run/);
  assert.match(status({ ...good(), lighthouse: null }, "MUST 4").evidence, /contrast not measured/);
  const contrast = good();
  contrast.lighthouse = [lh("index.html", "mobile", { contrastFailures: 3 }), lh("index.html", "desktop")];
  assert.match(status(contrast, "MUST 4").evidence, /index\.html \(mobile\): 3 text element\(s\) below the WCAG AA contrast ratio/);
  const form = good();
  form.browser = [shot("index.html", 390), shot("index.html", 1280, { formCheck: { forms: 1, submitted: 0, problems: ["submitting led to a 404 page"] } })];
  assert.match(status(form, "MUST 4").evidence, /index\.html at 1280px: form: submitting led to a 404 page/);
  const ok = good();
  ok.browser = [shot("index.html", 390), shot("index.html", 1280, { formCheck: { forms: 1, submitted: 1, problems: [] } })];
  assert.match(status(ok, "MUST 4").evidence, /the form submitted and landed on a working page/);
});

test("MUST 4: every basic is named when missing: title and description length, one h1, lang, viewport, alt, labels, broken links, console errors, failed requests", () => {
  const c = good();
  c.pages = [analyzePage("index.html", '<!doctype html><html><head><title>t</title></head><body><h1>a</h1><h1>b</h1><img src="x.png"><input name="q"></body></html>')];
  c.broken = [{ file: "index.html", href: "gone.html", why: "gone.html does not exist" }];
  c.browser = [shot("index.html", 390, { consoleErrors: ["Uncaught TypeError: x"] }), shot("index.html", 1280, { failedRequests: ["404 http://x/missing.png"] })];
  const e = status(c, "MUST 4").evidence;
  for (const part of ["title is 1 characters", "description is 0 characters", "2 h1 headings", "no lang", "no viewport", "1 image(s) without alt", "1 form field(s) without a label", "gone.html", "console error: Uncaught TypeError", "failed request: 404"]) assert.ok(e.includes(part), `${part} in: ${e}`);
});

test("MUST 5: a form that posts to another site, or a payment script, fails", () => {
  assert.equal(status({ ...good(), externalActions: ["index.html: form posts to https://pay.example.org/charge"] }, "MUST 5").status, "fail");
  assert.equal(status(good(), "MUST 5").status, "pass");
});

test("A 7: any Lighthouse score under 90 on phone or desktop, or a page over 1 MB, keeps it at B-ready and names the score; a failed run is not a pass", () => {
  const c = good();
  c.lighthouse = [lh("index.html", "mobile", { performance: 71 }), lh("index.html", "desktop", { seo: 88, totalBytes: 2_500_000 })];
  const g = gradeSite(c);
  assert.equal(g.grade, "B-ready");
  assert.match(status(c, "A 7").evidence, /index\.html \(mobile\): performance 71/);
  assert.match(status(c, "A 7").evidence, /index\.html \(desktop\): SEO 88/);
  assert.match(status(c, "A 7").evidence, /2500 kB/);
  assert.equal(gradeSite({ ...good(), lighthouse: null }).grade, "FAIL", "without Lighthouse the contrast is unmeasured, so a MUST fails");
  assert.equal(gradeSite({ ...good(), pages: [], browser: [], lighthouse: [] }).grade, "FAIL");
});
