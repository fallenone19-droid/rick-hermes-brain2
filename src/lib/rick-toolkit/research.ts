import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isEngineInstalled, loadToolkitConfig, resolveInstalledPath } from "./registry";
import { engineInstalledPython, runPythonJson } from "./python";

export type ResearchPage = {
  capability: "rick-research";
  engine: string;
  mock: boolean;
  url: string;
  status: number;
  title: string;
  text: string;
  links: string[];
};

export type UrlVerdict = { ok: true } | { ok: false; reason: string };

const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal|.*\.lan)$|^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|^\[?(::1|fe80:|fc|fd)/i;

/**
 * Policy for rick-research: reading only. http(s) pages on public hosts, no credentials in the URL.
 * file:// is allowed only when the caller opts in (tests, local fixtures). Hostnames are checked by name, not by DNS.
 */
export function checkResearchUrl(raw: string, opts: { allowFile?: boolean } = {}): UrlVerdict {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return { ok: false, reason: "not_a_url" };
  }
  if (u.protocol === "file:") return opts.allowFile ? { ok: true } : { ok: false, reason: "file_not_allowed" };
  if (u.protocol !== "http:" && u.protocol !== "https:") return { ok: false, reason: `scheme_not_allowed:${u.protocol}` };
  if (u.username || u.password) return { ok: false, reason: "credentials_in_url" };
  if (PRIVATE_HOST.test(u.hostname)) return { ok: false, reason: "private_host" };
  return { ok: true };
}

/** Environment Chromium needs: where the browsers live and the unpacked system libraries (no root on this PC). */
export function playwrightEnv(repoRoot: string): Record<string, string> {
  const cap = loadToolkitConfig(repoRoot).capabilities["rick-research"];
  if (!cap) throw new Error("rick_research_not_configured");
  const browsers = resolveInstalledPath(cap.settings?.browsersPath ?? "~/.rick-toolkit/browsers", repoRoot);
  if (!fs.existsSync(browsers) || fs.readdirSync(browsers).length === 0) throw new Error("rick_research_browser_not_installed");
  const env: Record<string, string> = { PLAYWRIGHT_BROWSERS_PATH: browsers };
  const lib = path.join(resolveInstalledPath(cap.settings?.systemLibsPath ?? "~/.rick-toolkit/syslibs", repoRoot), "usr", "lib", `${os.arch() === "arm64" ? "aarch64" : "x86_64"}-linux-gnu`);
  if (fs.existsSync(lib)) env.LD_LIBRARY_PATH = [lib, process.env.LD_LIBRARY_PATH].filter(Boolean).join(":");
  return env;
}

/**
 * rick-research: load one page and return its text and links. Read only: the engine never clicks, types or submits.
 * Agent-style browsing (browser-use, which needs a cloud model and the $5/week research cap) is installed but not wired.
 */
export function readPage(url: string, opts: { repoRoot?: string; mock?: boolean; allowFile?: boolean; timeoutMs?: number } = {}): ResearchPage {
  const repoRoot = opts.repoRoot ?? process.cwd();
  const cap = loadToolkitConfig(repoRoot).capabilities["rick-research"];
  if (!cap) throw new Error("rick_research_not_configured");
  const v = checkResearchUrl(url, { allowFile: opts.allowFile });
  if (!v.ok) throw new Error(`rick_research_url_refused:${v.reason}`);
  if (opts.mock) {
    return { capability: "rick-research", engine: cap.engine, mock: true, url, status: 200, title: "[mock page]", text: "[mock page text]", links: [] };
  }
  const engine = cap.engines[cap.engine];
  if (engine?.blocked) throw new Error(`rick_research_license_blocked:${cap.engine}`);
  if (!engine || !isEngineInstalled(engine, repoRoot)) throw new Error(`rick_research_engine_not_installed:${cap.engine}`);
  const env = playwrightEnv(repoRoot);
  const r = runPythonJson<Omit<ResearchPage, "capability" | "engine" | "mock">>({
    repoRoot,
    python: engineInstalledPython(repoRoot, "rick-research", cap.engine),
    script: "research/research_runner.py",
    input: { url, timeoutMs: opts.timeoutMs ?? 20_000, maxChars: 20_000 },
    env,
    timeoutMs: (opts.timeoutMs ?? 20_000) + 30_000,
  });
  return { capability: "rick-research", engine: cap.engine, mock: false, ...r };
}
