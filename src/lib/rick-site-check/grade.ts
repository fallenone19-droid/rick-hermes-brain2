/**
 * Grades a website against the website-build rubric (skills/website-build/RUBRIC.md) from what the tools measured. Every line is pass, fail, or "review": a line a tool cannot judge
 * (is the visitor's one job clear? is the price right?) is handed to the Inspector with the evidence the tool did gather, never passed by the tool.
 */
import type { LinkProblem, PageFacts } from "./analyze";

export type BrowserFacts = {
  page: string;
  width: number;
  overflowX: boolean;
  smallestTextPx: number;
  smallTapTargets: number;
  consoleErrors: string[];
  failedRequests: string[];
  screenshot: string;
  h1Text: string;
  /** the first form on the page was filled and submitted (desktop width only); problems name what went wrong */
  formCheck: { forms: number; submitted: number; problems: string[] };
};
export type LighthouseScores = { page: string; form: "mobile" | "desktop"; performance: number; accessibility: number; bestPractices: number; seo: number; totalBytes: number; lcpMs: number; cls: number; tbtMs: number; contrastFailures: number };
export type SiteCheck = { pages: PageFacts[]; broken: LinkProblem[]; browser: BrowserFacts[] | null; lighthouse: LighthouseScores[] | null; externalActions: string[] };
export type Line = { id: string; level: "MUST" | "A"; text: string; status: "pass" | "fail" | "review"; evidence: string };
export type Grade = { grade: "A-ready" | "B-ready" | "FAIL"; lines: Line[]; misses: string[] };

export const THRESHOLDS = { lighthouse: 90, pageBytes: 1_000_000, minWords: 40, minHomeWords: 120, minTextPx: 16, titleMin: 10, titleMax: 70, descMin: 50, descMax: 165 };

const join = (xs: string[], n = 6) => (xs.length > n ? `${xs.slice(0, n).join("; ")}; and ${xs.length - n} more` : xs.join("; "));

export function gradeSite(c: SiteCheck, t = THRESHOLDS): Grade {
  const lines: Line[] = [];
  const add = (id: string, level: Line["level"], text: string, status: Line["status"], evidence: string) => lines.push({ id, level, text, status, evidence });

  // MUST 1: needs a person's eye
  add("MUST 1", "MUST", "The visitor and the page's one job are stated; the page delivers it above the fold.", "review", c.pages.length ? `first page headings: ${join(c.browser?.filter((b) => b.width >= 1000).map((b) => `${b.page}: "${b.h1Text.slice(0, 80)}"`) ?? c.pages.map((p) => p.file))}` : "no pages");

  // MUST 2: real copy
  const placeholder = c.pages.filter((p) => p.placeholders.length).map((p) => `${p.file}: ${p.placeholders.join(", ")}`);
  const thin = c.pages.filter((p, i) => p.words < (i === 0 ? t.minHomeWords : t.minWords)).map((p, i) => `${p.file}: ${p.words} words, at least ${i === 0 ? t.minHomeWords : t.minWords} expected`);
  add("MUST 2", "MUST", "Real copy and sections; no placeholder text.", !c.pages.length || placeholder.length || thin.length ? "fail" : "pass", c.pages.length ? (placeholder.length || thin.length ? [...placeholder.map((x) => `placeholder text in ${x}`), ...thin.map((x) => `too little copy (${x})`)].join("; ") : `${c.pages.length} page(s), no placeholder text, the home page has at least ${t.minHomeWords} words and every other page at least ${t.minWords}`) : "no pages found");

  // MUST 3: phone and desktop
  if (!c.browser) add("MUST 3", "MUST", "Phone (390 px) and desktop both checked with screenshots; no sideways scroll; tap targets and text sizes met.", "fail", "the browser check did not run");
  else {
    const phone = c.browser.filter((b) => b.width <= 480);
    const desktop = c.browser.filter((b) => b.width >= 1000);
    const missing = c.pages.filter((p) => !phone.some((b) => b.page === p.file) || !desktop.some((b) => b.page === p.file)).map((p) => p.file);
    const overflow = phone.filter((b) => b.overflowX).map((b) => b.page);
    const tiny = c.browser.filter((b) => b.smallestTextPx > 0 && b.smallestTextPx < t.minTextPx).map((b) => `${b.page} at ${b.width}px: ${b.smallestTextPx}px`);
    const taps = phone.filter((b) => b.smallTapTargets > 0).map((b) => `${b.page}: ${b.smallTapTargets} control(s) under 44px`);
    const fails = [...missing.map((m) => `no phone and desktop screenshot of ${m}`), ...overflow.map((o) => `${o} scrolls sideways on a phone`), ...tiny.map((x) => `text too small (${x})`), ...taps];
    add("MUST 3", "MUST", "Phone (390 px) and desktop both checked with screenshots; no sideways scroll; tap targets and text sizes met.", fails.length ? "fail" : "pass", fails.length ? join(fails) : `${phone.length} phone and ${desktop.length} desktop screenshot(s) saved; no sideways scroll; smallest text ${Math.min(...c.browser.map((b) => b.smallestTextPx || 99))}px; no control under 44px`);
  }

  // MUST 4: the basics a buyer checks
  const fails4: string[] = [];
  for (const p of c.pages) {
    if (p.title.length < t.titleMin || p.title.length > t.titleMax) fails4.push(`${p.file}: title is ${p.title.length} characters (${t.titleMin}-${t.titleMax} expected)`);
    if (p.description.length < t.descMin || p.description.length > t.descMax) fails4.push(`${p.file}: description is ${p.description.length} characters (${t.descMin}-${t.descMax} expected)`);
    if (p.h1Count !== 1) fails4.push(`${p.file}: ${p.h1Count} h1 headings (exactly 1 expected)`);
    if (!p.lang) fails4.push(`${p.file}: no lang on the html element`);
    if (!p.hasViewport) fails4.push(`${p.file}: no viewport meta tag`);
    const noAlt = p.imgs.filter((i) => i.alt === null).length;
    if (noAlt) fails4.push(`${p.file}: ${noAlt} image(s) without alt text`);
    if (p.formFieldsWithoutLabel) fails4.push(`${p.file}: ${p.formFieldsWithoutLabel} form field(s) without a label`);
  }
  for (const b of c.broken) fails4.push(`${b.file}: ${b.href} (${b.why})`);
  for (const b of c.browser ?? []) {
    if (b.consoleErrors.length) fails4.push(`${b.page} at ${b.width}px: console error: ${b.consoleErrors[0]!.slice(0, 100)}`);
    if (b.failedRequests.length) fails4.push(`${b.page} at ${b.width}px: failed request: ${b.failedRequests[0]!.slice(0, 100)}`);
  }
  if (!c.browser) fails4.push("the browser did not run: console errors, failed requests and the form were not measured");
  for (const b of c.browser ?? []) for (const pr of b.formCheck.problems) fails4.push(`${b.page} at ${b.width}px: form: ${pr}`);
  if (!c.lighthouse) fails4.push("contrast not measured: Lighthouse did not run");
  else for (const l of c.lighthouse) if (l.contrastFailures > 0) fails4.push(`${l.page} (${l.form}): ${l.contrastFailures} text element(s) below the WCAG AA contrast ratio`);
  add("MUST 4", "MUST", "Title, description, contrast, links, images and form behaviour work.", !c.pages.length || fails4.length ? "fail" : "pass", fails4.length ? join(fails4, 10) : `${c.pages.length} page(s): titles, descriptions, one h1, lang, viewport, alt text, labels, links and images all fine; no console errors or failed requests; contrast measured by Lighthouse; the form submitted${c.browser?.some((b) => b.formCheck.submitted) ? " and landed on a working page" : " (no form, or a disabled demo form)"}`);

  // MUST 5: nothing real happens
  add("MUST 5", "MUST", "For a payment or sign-up flow nothing real happens (no charge, no account, no key).", c.externalActions.length ? "fail" : "pass", c.externalActions.length ? `a form or script reaches outside the site: ${join(c.externalActions)}` : "no form posts to another site and no payment script is loaded");

  // A 7: measured speed, accessibility, SEO, weight
  if (!c.lighthouse) add("A 7", "A", `Lighthouse performance, accessibility, best practices and SEO are all at least ${t.lighthouse}, on phone and desktop, and no page is over ${Math.round(t.pageBytes / 1000)} kB.`, "fail", "Lighthouse did not run");
  else {
    const low: string[] = [];
    for (const l of c.lighthouse) {
      for (const [name, v] of [["performance", l.performance], ["accessibility", l.accessibility], ["best practices", l.bestPractices], ["SEO", l.seo]] as const) if (v < t.lighthouse) low.push(`${l.page} (${l.form}): ${name} ${v}`);
      if (l.totalBytes > t.pageBytes) low.push(`${l.page} (${l.form}): ${Math.round(l.totalBytes / 1000)} kB`);
    }
    const worst = Math.min(...c.lighthouse.flatMap((l) => [l.performance, l.accessibility, l.bestPractices, l.seo]));
    add("A 7", "A", `Lighthouse performance, accessibility, best practices and SEO are all at least ${t.lighthouse}, on phone and desktop, and no page is over ${Math.round(t.pageBytes / 1000)} kB.`, low.length ? "fail" : "pass", low.length ? join(low, 10) : `${c.lighthouse.length} run(s); lowest score ${worst}; heaviest page ${Math.round(Math.max(...c.lighthouse.map((l) => l.totalBytes)) / 1000)} kB`);
  }
  add("A 8", "A", "Price, running cost and margin are shown; a competitor comparison for the offer.", "review", "not something a tool can judge: the Inspector reads the pull request's pricing and comparison");

  const mustFail = lines.filter((l) => l.level === "MUST" && l.status === "fail");
  const aFail = lines.filter((l) => l.level === "A" && l.status === "fail");
  const grade: Grade["grade"] = mustFail.length ? "FAIL" : aFail.length ? "B-ready" : "A-ready";
  return { grade, lines, misses: [...mustFail, ...aFail].map((l) => `${l.id}: ${l.evidence}`) };
}
