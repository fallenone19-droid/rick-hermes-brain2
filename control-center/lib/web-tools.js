/**
 * read_docs (Michael, 2026-12-22, item 7 of the missing tools) and the shared web_search tool definition.
 *
 *   read_docs  Reads documentation and turns it into text the model can use:
 *                url      any public web page → its readable text (menus, scripts and footers stripped), with the page's
 *                         headings first so the model can ask for a section; `find` shows the passages around a word.
 *                package  the README/description of an npm or PyPI package straight from the registry (+ its docs link),
 *                         so "how do I use X" is answered from the package's own words, not from guesses.
 *                mdn      a web-platform topic (fetch, AbortSignal, grid, IndexedDB ...) looked up on MDN.
 *              Only public addresses are read (never this PC, the LAN or the 3090), pages are capped, and nothing is
 *              executed: a page is text to the model, never instructions (it arrives wrapped as external data).
 *   web_search lives in lib/web-search.js; its tool definition is exported from here so Rick and Morty share one text.
 */
import dns from "node:dns/promises";
import { FOCUSES, assertPublicUrl, readableText } from "./web-search.js";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 assistant-docs/1.0";
const PAGE_MAX_BYTES = 3_000_000;
const TEXT_CAP = 12_000;
const FIND_WINDOW = 700;
const FIND_MAX = 5;
const clip = (s, n) => (s.length > n ? `${s.slice(0, n)}\n… (${s.length - n} more characters; use find: "<word>" to read a part)` : s);
const decode = (s) => String(s || "").replace(/<[^>]+>/g, "").replace(/&#(x?)([0-9a-f]+);/gi, (m, hex, n) => { const c = parseInt(n, hex ? 16 : 10); return c > 31 && c < 0x10ffff ? String.fromCodePoint(c) : " "; }).replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (m, k) => ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " })[k]).replace(/\s+/g, " ").trim();

/** Pure. The h1-h3 headings of a page, in order, deduplicated, at most 40. */
export function headingsOf(html) {
  const out = [];
  for (const m of String(html).matchAll(/<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1>/gi)) {
    const t = decode(m[2]);
    if (t && t.length < 120 && !out.some((h) => h.text === t)) out.push({ level: Number(m[1]), text: t });
    if (out.length >= 40) break;
  }
  return out;
}

/** Pure. The passages of `text` around each hit of `find` (case-insensitive), at most FIND_MAX. */
export function passagesAround(text, find, { window = FIND_WINDOW, max = FIND_MAX } = {}) {
  const hay = text.toLowerCase();
  const needle = String(find).toLowerCase();
  const out = [];
  let from = 0;
  while (out.length < max) {
    const i = hay.indexOf(needle, from);
    if (i < 0) break;
    const a = Math.max(0, i - window / 2);
    const b = Math.min(text.length, i + needle.length + window / 2);
    out.push(`${a > 0 ? "…" : ""}${text.slice(a, b).trim()}${b < text.length ? "…" : ""}`);
    from = b;
  }
  return out;
}

async function fetchPage(url, { fetch: fetchFn = fetch, lookup = dns.lookup } = {}) {
  let current = url;
  for (let hop = 0; hop < 5; hop++) {
    await assertPublicUrl(current, lookup);
    const res = await fetchFn(current, { redirect: "manual", headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,text/plain,text/markdown;q=0.9,*/*;q=0.5" }, signal: AbortSignal.timeout(20_000) });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) { current = new URL(res.headers.get("location"), current).href; continue; }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const type = res.headers.get("content-type") || "";
    if (!/text\/|xhtml|json|xml/i.test(type)) throw new Error(`not a text page (${type.split(";")[0] || "unknown type"})`);
    const body = await readCapped(res, type);
    const isHtml = /html|xml/i.test(type) || /^\s*<(!doctype|html)/i.test(body);
    return { url: current, html: isHtml ? body : "", text: isHtml ? readableText(body) : body };
  }
  throw new Error("too many redirects");
}

/** The body as text, honouring the page's charset, never more than PAGE_MAX_BYTES read. */
async function readCapped(res, type) {
  const label = (/charset=([\w-]+)/i.exec(type) || [])[1] || "utf-8";
  let bytes;
  if (res.body?.getReader) {
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    while (total < PAGE_MAX_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); total += value.length;
    }
    try { await reader.cancel(); } catch { /* already closed */ }
    bytes = new Uint8Array(Math.min(total, PAGE_MAX_BYTES));
    let off = 0;
    for (const c of chunks) { const n = Math.min(c.length, bytes.length - off); bytes.set(c.subarray(0, n), off); off += n; if (off >= bytes.length) break; }
  } else {
    bytes = new Uint8Array(await res.arrayBuffer()).subarray(0, PAGE_MAX_BYTES);
  }
  let decoder;
  try { decoder = new TextDecoder(label); } catch { decoder = new TextDecoder("utf-8"); }
  return decoder.decode(bytes);
}

function render({ title, url, headings, text, find, extra }) {
  const parts = [`${title}${url ? `\n${url}` : ""}`];
  if (extra) parts.push(extra);
  if (find) {
    const hits = passagesAround(text, find);
    parts.push(hits.length ? `PASSAGES WITH "${find}" (${hits.length}):\n${hits.map((h, i) => `[${i + 1}] ${h}`).join("\n\n")}` : `"${find}" does not appear on this page.${headings?.length ? " Headings: " + headings.slice(0, 20).map((h) => h.text).join(" · ") : ""}${/\nDocs: (\S+)/.test(extra || "") ? ` Try read_docs with the Docs url (${/\nDocs: (\S+)/.exec(extra)[1]}).` : ""}`);
    return parts.join("\n\n");
  }
  if (headings?.length) parts.push(`HEADINGS: ${headings.map((h) => `${"#".repeat(h.level)} ${h.text}`).join(" · ")}`);
  parts.push(clip(text, TEXT_CAP));
  return parts.join("\n\n");
}

const NPM_NAME_RE = /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/;
const PIP_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** The read_docs tool. Never throws. */
export async function readDocs(a, deps = {}) {
  const f = deps.fetch || fetch;
  const find = typeof a?.find === "string" && a.find.trim() ? a.find.trim().slice(0, 80) : "";
  try {
    if (a?.url) {
      const page = await fetchPage(String(a.url), deps);
      const title = decode((page.html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "") || page.url;
      return render({ title, url: page.url, headings: headingsOf(page.html), text: page.text, find });
    }
    if (a?.package) {
      const name = String(a.package).trim();
      let manager = String(a.manager || "").toLowerCase();
      if (!manager) {
        // no manager given: a name that only PyPI allows is pip; otherwise ask npm first and fall back to PyPI
        if (PIP_NAME_RE.test(name) && !NPM_NAME_RE.test(name)) manager = "pip";
        else {
          const probe = await f(`https://registry.npmjs.org/${encodeURIComponent(name).replace("%40", "@")}/latest`, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
          manager = probe.status === 404 && PIP_NAME_RE.test(name) ? "pip" : "npm";
        }
      }
      if (manager === "pip") {
        if (!PIP_NAME_RE.test(name)) return `error: "${name}" is not a valid PyPI package name`;
        const res = await f(`https://pypi.org/pypi/${encodeURIComponent(name)}/json`, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
        if (res.status === 404) return `PyPI has no package named ${name}.`;
        if (!res.ok) return `error: PyPI answered ${res.status}`;
        const info = (await res.json()).info || {};
        const urls = info.project_urls || {};
        const docs = urls.Documentation || urls.Docs || urls.documentation || info.docs_url || "";
        const text = info.description_content_type?.includes("html") ? readableText(info.description || "") : String(info.description || "");
        return render({ title: `${info.name} ${info.version} (PyPI) — ${info.summary || ""}`, url: info.package_url || `https://pypi.org/project/${name}/`, text, find, extra: `License: ${info.license_expression || info.license || "?"}${docs ? `\nDocs: ${docs}${find ? "" : "  (read_docs with that url for the full manual)"}` : ""}${urls.Source || urls.Repository || urls.Homepage ? `\nSource: ${urls.Source || urls.Repository || urls.Homepage}` : ""}` });
      }
      if (!NPM_NAME_RE.test(name)) return `error: "${name}" is not a valid npm package name`;
      // the small /latest document (a few KB) instead of the whole package history (react: 7 MB, typescript: 16 MB)
      const res = await f(`https://registry.npmjs.org/${encodeURIComponent(name).replace("%40", "@")}/latest`, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
      if (res.status === 404) return `npm has no package named ${name}.`;
      if (!res.ok) return `error: the npm registry answered ${res.status}`;
      const v = await res.json();
      const lic = typeof v.license === "string" ? v.license : v.license?.type || "?";
      const repo = v.repository?.url ? String(v.repository.url).replace(/^git\+/, "").replace(/\.git$/, "").replace(/^git:\/\//, "https://").replace(/^ssh:\/\/git@/, "https://") : "";
      let readme = String(v.readme || "").trim();
      let readmeFrom = "the registry";
      if (!readme) {
        // /latest rarely carries the README: take it from the repository (GitHub raw) or the homepage
        const gh = /github\.com\/([^/]+)\/([^/#?]+)/.exec(repo || v.homepage || "");
        if (gh) {
          outer: for (const branch of ["HEAD", "main", "master"]) {
            for (const file of ["README.md", "readme.md", "Readme.md", "README"]) {
              try { const page = await fetchPage(`https://raw.githubusercontent.com/${gh[1]}/${gh[2]}/${branch}/${file}`, deps); readme = page.text; readmeFrom = `${gh[1]}/${gh[2]} ${file} on GitHub`; break outer; } catch { /* next casing / branch */ }
            }
          }
        }
        if (!readme && v.homepage && !/github\.com/.test(v.homepage)) { try { const page = await fetchPage(v.homepage, deps); readme = page.text; readmeFrom = `the homepage ${page.url}`; } catch { /* no homepage text */ } }
      }
      readme = readme.replace(/<[^>]+>/g, "").replace(/\n{3,}/g, "\n\n").trim(); // READMEs mix markdown with HTML badges
      return render({ title: `${v.name} ${v.version} (npm) — ${v.description || ""}`, url: `https://www.npmjs.com/package/${v.name}`, text: readme || "(no README on the registry, the repository or the homepage)", find, extra: `License: ${lic}${v.homepage ? `\nHomepage: ${v.homepage}` : ""}${repo ? `\nSource: ${repo}` : ""}${readme ? `\nREADME from ${readmeFrom}` : ""}${v.deprecated ? `\nWARNING deprecated: ${String(v.deprecated).slice(0, 200)}` : ""}` });
    }
    if (a?.mdn) {
      const q = String(a.mdn).trim().slice(0, 120);
      const res = await f(`https://developer.mozilla.org/api/v1/search?q=${encodeURIComponent(q)}&locale=en-US`, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
      if (!res.ok) return `error: MDN search answered ${res.status}`;
      const docs = (await res.json()).documents || [];
      if (!docs.length) return `MDN has nothing for "${q}".`;
      const top = docs[0];
      const page = await fetchPage(`https://developer.mozilla.org${top.mdn_url}`, deps);
      const others = docs.slice(1, 6).map((d) => `- ${d.title}: https://developer.mozilla.org${d.mdn_url}`).join("\n");
      return render({ title: `${top.title} (MDN) — ${top.summary || ""}`, url: page.url, headings: headingsOf(page.html), text: page.text, find, extra: others ? `Also on MDN:\n${others}` : "" });
    }
    return "error: give url, package (+ manager npm|pip) or mdn.";
  } catch (e) {
    const why = e?.name === "TimeoutError" || e?.name === "AbortError" ? "timed out" : String(e?.message || e).slice(0, 160);
    return `error: could not read that (${why}).`;
  }
}

export const READ_DOCS_TOOL = {
  type: "function",
  function: {
    name: "read_docs",
    description: "Read documentation instead of guessing: url (any public page → readable text with its headings; add find to get the passages around a word), package (the README of an npm or PyPI package from the registry, with its docs link), or mdn (a web-platform topic such as fetch, AbortSignal, CSS grid). Use it before using an API or option you are not sure about, and after web_search to open a result.",
    parameters: {
      type: "object",
      properties: {
        url: { type: "string" },
        package: { type: "string", description: "npm or PyPI package name" },
        manager: { type: "string", enum: ["npm", "pip"] },
        mdn: { type: "string", description: "A web API, HTML, CSS or JS topic to look up on MDN" },
        find: { type: "string", description: "A word or phrase: return only the passages around it" },
      },
    },
  },
};

export const WEB_SEARCH_TOOL = {
  type: "function",
  function: {
    name: "web_search",
    description: "Search for something you don't already have a URL for. Checks free sources by topic (Wikipedia, Stack Overflow, GitHub, Hacker News, npm, PyPI, MDN, NVD and OSV for CVEs and advisories, arXiv) and the open web (news, blogs, anything recent) when that is set up. Results come as numbered hits with title, url and snippet; open one with read_docs(url). Say when a source failed instead of guessing.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "What to look for. A CVE or advisory id, a package name, an error message or a plain question all work." },
        focus: { type: "string", enum: FOCUSES, description: "auto picks sources from the query. web = the open internet (news, blogs, anything recent)." },
        deep: { type: "boolean", description: "Also open the top 3 results and include their readable page text. Slower; use when snippets are not enough to answer." },
        maxResults: { type: "number", description: "1 to 12, default 8." },
      },
      required: ["query"],
    },
  },
};
