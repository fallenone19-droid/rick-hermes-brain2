/**
 * Runs the website checks: reads the site's pages, serves the folder on a throw-away local port, opens each page in a real browser at phone and desktop width (screenshots, sideways
 * scroll, text size, tap targets, console errors), runs Lighthouse on the phone and desktop view of each page, and grades the result against the website-build rubric.
 * Development tool: it needs the tools in rick/toolkit/site-check (npm ci, a Chromium) and never touches the network except to its own local server.
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { analyzePage, brokenReferences, idsOf, type PageFacts } from "./analyze";
import { gradeSite, type BrowserFacts, type Grade, type LighthouseScores, type SiteCheck } from "./grade";

const MIME: Record<string, string> = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml" };

export function listHtmlFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name.startsWith(".")) continue;
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (/\.html?$/i.test(e.name)) out.push(path.relative(dir, full).split(path.sep).join("/"));
    }
  };
  walk(dir);
  return out.sort((a, b) => (a === "index.html" ? -1 : b === "index.html" ? 1 : a.localeCompare(b)));
}

/** Reads the site: the facts of every page and the broken links and images. */
export function readSite(dir: string, pages?: string[]): { pages: PageFacts[]; broken: ReturnType<typeof brokenReferences>; externalActions: string[] } {
  const files = pages?.length ? pages : listHtmlFiles(dir);
  const html = new Map(files.map((f) => [f, fs.readFileSync(path.join(dir, f), "utf8")]));
  const facts = files.map((f) => analyzePage(f, html.get(f)!));
  const exists = (rel: string) => {
    const p = path.join(dir, rel);
    return p.startsWith(path.resolve(dir)) && fs.existsSync(p) && fs.statSync(p).isFile();
  };
  const idCache = new Map<string, Set<string>>();
  const ids = (f: string) => {
    if (!idCache.has(f)) idCache.set(f, exists(f) ? idsOf(html.get(f) ?? fs.readFileSync(path.join(dir, f), "utf8")) : new Set());
    return idCache.get(f)!;
  };
  const externalActions: string[] = [];
  for (const [f, text] of html) {
    for (const m of text.matchAll(/<form\b[^>]*\baction\s*=\s*["'](https?:\/\/[^"']+)["']/gi)) externalActions.push(`${f}: form posts to ${m[1]}`);
    for (const m of text.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']*(?:js\.stripe\.com|paypal\.com\/sdk|checkout\.|paddle\.com|lemonsqueezy)[^"']*)["']/gi)) externalActions.push(`${f}: loads ${m[1]}`);
  }
  return { pages: facts, broken: brokenReferences(facts, exists, ids), externalActions };
}

export async function serveFolder(dir: string): Promise<{ url: string; close: () => Promise<void> }> {
  const root = path.resolve(dir);
  const server = http.createServer((req, res) => {
    let rel = decodeURIComponent((req.url ?? "/").split("?")[0]!);
    if (rel.endsWith("/")) rel += "index.html";
    const file = path.resolve(root, `.${rel}`);
    if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("not found");
      return;
    }
    res.writeHead(200, { "content-type": MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => new Promise((r) => server.close(() => r())) };
}

export function toolsDir(env: NodeJS.ProcessEnv = process.env): string {
  return path.resolve(env.RICK_SITE_TOOLS || path.join(process.cwd(), "rick", "toolkit", "site-check"));
}

/** The environment the tools run in: shared libraries Chromium needs, when they were unpacked without root (see the README), and a platform override when Playwright does not know the OS. */
export function toolEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const libs = env.RICK_SITE_CHROME_LIBS || path.join(os.homedir(), ".rick-toolkit", "site-check-libs", "usr", "lib", "x86_64-linux-gnu");
  const out: NodeJS.ProcessEnv = { ...env };
  if (fs.existsSync(libs)) out.LD_LIBRARY_PATH = `${libs}${env.LD_LIBRARY_PATH ? `:${env.LD_LIBRARY_PATH}` : ""}`;
  return out;
}

export function toolsReady(dir: string): { ok: boolean; why: string } {
  if (!fs.existsSync(path.join(dir, "node_modules", "playwright")) || !fs.existsSync(path.join(dir, "node_modules", "lighthouse"))) return { ok: false, why: `the tools are not installed: run "npm ci" in ${dir}` };
  return { ok: true, why: "" };
}

const run = (cmd: string, args: string[], opts: { cwd: string; env: NodeJS.ProcessEnv; timeoutMs: number }): Promise<{ code: number | null; stdout: string; stderr: string }> =>
  new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: opts.cwd, env: opts.env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), opts.timeoutMs);
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });

export async function runBrowser(tools: string, base: string, pages: string[], outDir: string, env: NodeJS.ProcessEnv): Promise<BrowserFacts[]> {
  const r = await run("node", [path.join(tools, "shoot.mjs"), JSON.stringify({ base, pages, out: outDir, widths: [[390, 844], [1280, 800]] })], { cwd: tools, env, timeoutMs: 240_000 });
  if (r.code !== 0) throw new Error(`the browser check failed: ${(r.stderr || r.stdout).replace(/\s+/g, " ").slice(0, 300)}`);
  const parsed = JSON.parse(r.stdout.trim().split("\n").pop()!) as Array<BrowserFacts & { page: string }>;
  return parsed;
}

export function chromePath(tools: string, env: NodeJS.ProcessEnv): string {
  const r = spawnSync("node", ["--input-type=module", "-e", 'import("playwright").then((m) => console.log(m.chromium.executablePath()))'], { cwd: tools, env, encoding: "utf8", timeout: 30_000 });
  const p = (r.stdout || "").trim().split("\n").pop() ?? "";
  if (!p || !fs.existsSync(p)) throw new Error(`no Chromium found for the tools (run "npx playwright install chromium" in ${tools}): ${p || (r.stderr || "").slice(0, 120)}`);
  return p;
}

export async function runLighthouse(tools: string, url: string, page: string, form: "mobile" | "desktop", env: NodeJS.ProcessEnv): Promise<LighthouseScores> {
  const chrome = chromePath(tools, env);
  // chrome-launcher on WSL makes a Windows-style profile folder inside the working folder unless it is told where to put one.
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "site-check-chrome-"));
  const args = [path.join(tools, "node_modules", "lighthouse", "cli", "index.js"), url, "--output=json", "--quiet", "--only-categories=performance,accessibility,best-practices,seo", `--chrome-flags=--headless=new --no-sandbox --user-data-dir=${profile}`, ...(form === "desktop" ? ["--preset=desktop"] : [])];
  const r = await run("node", args, { cwd: tools, env: { ...env, CHROME_PATH: chrome }, timeoutMs: 180_000 }).finally(() => fs.rmSync(profile, { recursive: true, force: true }));
  let json: { categories?: Record<string, { score: number | null }>; audits?: Record<string, { numericValue?: number; score?: number | null; details?: { items?: unknown[] } }> };
  try {
    json = JSON.parse(r.stdout);
  } catch {
    throw new Error(`Lighthouse did not answer for ${page} (${form}): ${(r.stderr || r.stdout).replace(/\s+/g, " ").slice(0, 200)}`);
  }
  const score = (k: string) => Math.round((json.categories?.[k]?.score ?? 0) * 100);
  return { page, form, performance: score("performance"), accessibility: score("accessibility"), bestPractices: score("best-practices"), seo: score("seo"), totalBytes: Math.round(json.audits?.["total-byte-weight"]?.numericValue ?? 0), lcpMs: Math.round(json.audits?.["largest-contentful-paint"]?.numericValue ?? 0), cls: Math.round((json.audits?.["cumulative-layout-shift"]?.numericValue ?? 0) * 1000) / 1000, tbtMs: Math.round(json.audits?.["total-blocking-time"]?.numericValue ?? 0), contrastFailures: json.audits?.["color-contrast"]?.score === 0 ? (json.audits["color-contrast"].details?.items?.length ?? 1) : 0 };
}

export type SiteCheckResult = { check: SiteCheck; grade: Grade; outDir: string };

export async function runSiteCheck(opts: { dir: string; outDir: string; pages?: string[]; lighthouse?: boolean; browser?: boolean; env?: NodeJS.ProcessEnv; tools?: string }): Promise<SiteCheckResult> {
  const env = toolEnv(opts.env ?? process.env);
  const tools = opts.tools ?? toolsDir(env);
  const site = readSite(opts.dir, opts.pages);
  fs.mkdirSync(opts.outDir, { recursive: true });
  let browser: BrowserFacts[] | null = null;
  let lighthouse: LighthouseScores[] | null = null;
  const wantBrowser = opts.browser !== false;
  const wantLighthouse = opts.lighthouse !== false;
  if ((wantBrowser || wantLighthouse) && site.pages.length) {
    const ready = toolsReady(tools);
    if (!ready.ok) throw new Error(ready.why);
    const server = await serveFolder(opts.dir);
    try {
      if (wantBrowser) browser = await runBrowser(tools, server.url, site.pages.map((p) => p.file), path.join(opts.outDir, "screens"), env);
      if (wantLighthouse) {
        lighthouse = [];
        for (const p of site.pages) for (const form of ["mobile", "desktop"] as const) lighthouse.push(await runLighthouse(tools, `${server.url}/${p.file}`, p.file, form, env));
      }
    } finally {
      await server.close();
    }
  }
  const check: SiteCheck = { pages: site.pages, broken: site.broken, browser, lighthouse, externalActions: site.externalActions };
  const grade = gradeSite(check);
  fs.writeFileSync(path.join(opts.outDir, "site-check.json"), `${JSON.stringify({ check, grade }, null, 1)}\n`, "utf8");
  fs.writeFileSync(path.join(opts.outDir, "site-check.md"), renderReport(check, grade), "utf8");
  return { check, grade, outDir: opts.outDir };
}

export function renderReport(c: SiteCheck, g: Grade): string {
  const lines: string[] = [`# Site check: ${g.grade}`, "", "| Line | Result | Evidence |", "|---|---|---|"];
  for (const l of g.lines) lines.push(`| ${l.id} | ${l.status.toUpperCase()} | ${l.evidence.replace(/\|/g, "/")} |`);
  if (c.lighthouse) {
    lines.push("", "## Lighthouse", "", "| Page | View | Performance | Accessibility | Best practices | SEO | Weight | LCP | CLS | TBT |", "|---|---|---|---|---|---|---|---|---|---|");
    for (const l of c.lighthouse) lines.push(`| ${l.page} | ${l.form} | ${l.performance} | ${l.accessibility} | ${l.bestPractices} | ${l.seo} | ${Math.round(l.totalBytes / 1000)} kB | ${l.lcpMs} ms | ${l.cls} | ${l.tbtMs} ms |`);
  }
  if (c.browser) {
    lines.push("", "## Screenshots", "");
    for (const b of c.browser) lines.push(`- ${b.page} at ${b.width}px: ${b.screenshot}`);
  }
  lines.push("", "## Pages", "", ...c.pages.map((p) => `- ${p.file}: "${p.title}" (${p.words} words, ${p.imgs.length} images, ${p.links.length} links)`));
  return `${lines.join("\n")}\n`;
}
