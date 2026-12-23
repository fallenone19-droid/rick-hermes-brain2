// web_search for Rick and Morty: free keyless sources first (tier 1), Ollama's search API for the open web (tier 2).
// No dependencies. Every source is an official public API; nothing here scrapes a page built for browsers.
// 2026-12-22 (item 7): MDN added for web-platform questions; and when this assistant has no Ollama search key (Morty's
// key is a local placeholder) the open web is asked through Rick's server on this PC (/api/internal/web-search), which
// searches with Rick's own key. The key itself never leaves Rick's process.
import fs from "node:fs";
import dns from "node:dns/promises";
import net from "node:net";

const UA = "assistant-search/1.0";
const SOURCE_TIMEOUT_MS = 8_000;
const RICK_BRIDGE_TIMEOUT_MS = 15_000;
const CACHE_TTL_MS = 15 * 60_000;
const BACKOFF_MS = 10 * 60_000;
const THIN_RESULTS = 3;
const PER_SOURCE_CAP = 3;
const DEEP_PAGES = 3;
const DEEP_CHARS = 3_000;
const DEEP_MAX_BYTES = 1_500_000;
export const FOCUSES = ["auto", "facts", "code", "security", "research", "web"];

const stripTags = (s) => String(s || "").replace(/<[^>]+>/g, "").replace(/&#(x?)([0-9a-f]+);/gi, (m, hex, n) => { const c = parseInt(n, hex ? 16 : 10); return c > 31 && c < 0x10ffff ? String.fromCodePoint(c) : " "; }).replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
const clip = (s, n = 300) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const day = (d) => {
  const t = d ? new Date(d) : null;
  return t && !Number.isNaN(t.getTime()) ? t.toISOString().slice(0, 10) : null;
};
const enc = encodeURIComponent;

async function getJson(fetchFn, url, init = {}) {
  const { timeoutMs = SOURCE_TIMEOUT_MS, ...rest } = init;
  const res = await fetchFn(url, { ...rest, headers: { "user-agent": UA, accept: "application/json", ...(rest.headers || {}) }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

/** Each source: (query, ctx) -> [{ title, url, snippet, date }]. `weight` is how much a hit from it is trusted in ranking. */
export const SOURCES = {
  wikipedia: {
    weight: 1.2,
    async run(q, { fetch }) {
      const j = await getJson(fetch, `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${enc(q)}&format=json&srlimit=4`);
      return (j.query?.search || []).map((r) => ({ title: r.title, url: `https://en.wikipedia.org/wiki/${enc(r.title.replace(/ /g, "_"))}`, snippet: stripTags(r.snippet), date: day(r.timestamp) }));
    },
  },
  duckduckgo: {
    weight: 1.1,
    async run(q, { fetch }) {
      const j = await getJson(fetch, `https://api.duckduckgo.com/?q=${enc(q)}&format=json&no_html=1&skip_disambig=1`);
      const out = [];
      if (j.Answer) out.push({ title: `Answer: ${stripTags(j.Answer)}`, url: j.AbstractURL || `https://duckduckgo.com/?q=${enc(q)}`, snippet: stripTags(j.Answer), date: null });
      if (j.AbstractText && j.AbstractURL) out.push({ title: j.Heading || q, url: j.AbstractURL, snippet: stripTags(j.AbstractText), date: null });
      for (const t of (j.RelatedTopics || []).filter((x) => x.FirstURL && x.Text).slice(0, 2)) out.push({ title: stripTags(t.Text).split(" - ")[0], url: t.FirstURL, snippet: stripTags(t.Text), date: null });
      return out;
    },
  },
  hackernews: {
    weight: 0.9,
    async run(q, { fetch }) {
      const j = await getJson(fetch, `https://hn.algolia.com/api/v1/search?query=${enc(q)}&tags=story&hitsPerPage=4`);
      return (j.hits || []).filter((h) => h.title).map((h) => ({ title: h.title, url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`, snippet: `${h.points ?? 0} points, ${h.num_comments ?? 0} comments on Hacker News`, date: day(h.created_at) }));
    },
  },
  stackexchange: {
    weight: 1.1,
    async run(q, { fetch, site = "stackoverflow" }) {
      const j = await getJson(fetch, `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${enc(q)}&site=${site}&pagesize=4`);
      return (j.items || []).map((r) => ({ title: stripTags(r.title), url: r.link, snippet: `${r.is_answered ? "answered" : "unanswered"}, score ${r.score}, tags: ${(r.tags || []).slice(0, 4).join(", ")}`, date: day(r.creation_date * 1000) }));
    },
  },
  github: {
    weight: 1.0,
    // Keyless search is limited to 10 requests a minute: one call per search, and a long backoff when refused.
    async run(q, { fetch }) {
      const j = await getJson(fetch, `https://api.github.com/search/repositories?q=${enc(q)}&per_page=4`, { headers: { accept: "application/vnd.github+json" } });
      return (j.items || []).map((r) => ({ title: r.full_name, url: r.html_url, snippet: `${r.description || "no description"} (${r.stargazers_count} stars, ${r.language || "n/a"})`, date: day(r.pushed_at) }));
    },
  },
  npm: {
    weight: 1.0,
    async run(q, { fetch }) {
      const j = await getJson(fetch, `https://registry.npmjs.org/-/v1/search?text=${enc(q)}&size=4`);
      return (j.objects || []).map(({ package: p }) => ({ title: `${p.name} ${p.version} (npm)`, url: p.links?.npm || `https://www.npmjs.com/package/${p.name}`, snippet: p.description || "no description", date: day(p.date) }));
    },
  },
  pypi: {
    weight: 1.0,
    // PyPI has no search API; this is an exact-name lookup, so it only runs for a single package-like word.
    async run(q, { fetch }) {
      const name = q.trim();
      if (!/^[A-Za-z0-9._-]{2,60}$/.test(name)) return [];
      try {
        const j = await getJson(fetch, `https://pypi.org/pypi/${enc(name)}/json`);
        return [{ title: `${j.info.name} ${j.info.version} (PyPI)`, url: j.info.package_url || `https://pypi.org/project/${j.info.name}/`, snippet: j.info.summary || "no summary", date: null }];
      } catch (e) {
        if (e.status === 404) return [];
        throw e;
      }
    },
  },
  nvd: {
    weight: 1.3,
    async run(q, { fetch }) {
      const id = q.match(/CVE-\d{4}-\d{4,7}/i)?.[0]?.toUpperCase();
      const j = await getJson(fetch, `https://services.nvd.nist.gov/rest/json/cves/2.0?${id ? `cveId=${id}` : `keywordSearch=${enc(q)}&resultsPerPage=4`}`);
      return (j.vulnerabilities || []).slice(0, 4).map(({ cve }) => {
        const m = cve.metrics?.cvssMetricV31?.[0]?.cvssData || cve.metrics?.cvssMetricV30?.[0]?.cvssData || cve.metrics?.cvssMetricV2?.[0]?.cvssData;
        return { title: `${cve.id}${m ? ` (CVSS ${m.baseScore}${m.baseSeverity ? ` ${m.baseSeverity}` : ""})` : ""}`, url: `https://nvd.nist.gov/vuln/detail/${cve.id}`, snippet: stripTags(cve.descriptions?.find((d) => d.lang === "en")?.value || ""), date: day(cve.published) };
      });
    },
  },
  osv: {
    weight: 1.3,
    // OSV looks up one advisory by id (CVE-, GHSA-, PYSEC-, ...); it has no free-text search.
    async run(q, { fetch }) {
      const id = q.match(/\b(?:CVE-\d{4}-\d{4,7}|GHSA(?:-[a-z0-9]{4}){3}|PYSEC-\d{4}-\d+|RUSTSEC-\d{4}-\d+|GO-\d{4}-\d+)\b/i)?.[0];
      if (!id) return [];
      try {
        const v = await getJson(fetch, `https://api.osv.dev/v1/vulns/${enc(/^GHSA/i.test(id) ? `GHSA${id.slice(4).toLowerCase()}` : id.toUpperCase())}`);
        const pkgs = [...new Set((v.affected || []).map((a) => `${a.package?.ecosystem}:${a.package?.name}`))].slice(0, 5).join(", ");
        return [{ title: `${v.id}: ${v.summary || "advisory"}`, url: `https://osv.dev/vulnerability/${v.id}`, snippet: `Affects ${pkgs || "see advisory"}. ${stripTags(v.details || "")}`, date: day(v.published) }];
      } catch (e) {
        if (e.status === 404) return [];
        throw e;
      }
    },
  },
  arxiv: {
    weight: 1.0,
    async run(q, { fetch }) {
      const res = await fetch(`https://export.arxiv.org/api/query?search_query=all:${enc(q)}&max_results=4`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS) });
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
      const xml = await res.text();
      return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => {
        const g = (tag) => stripTags(e.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`))?.[1] || "");
        return { title: g("title"), url: g("id"), snippet: g("summary"), date: day(g("published")) };
      });
    },
  },
  mdn: {
    weight: 1.1,
    async run(q, { fetch }) {
      const j = await getJson(fetch, `https://developer.mozilla.org/api/v1/search?q=${enc(q)}&locale=en-US`);
      return (j.documents || []).slice(0, 4).map((d) => ({ title: `${d.title} (MDN)`, url: `https://developer.mozilla.org${d.mdn_url}`, snippet: stripTags(d.summary || ""), date: null }));
    },
  },
  rick: {
    weight: 1.15,
    needsRick: true,
    async run(q, { fetch, rick }) {
      // Rick runs several sources with 8 s each; give him room (RICK_BRIDGE_TIMEOUT_MS)
      const j = await getJson(fetch, `${rick.url}/api/internal/web-search`, { method: "POST", headers: { "x-internal-token": rick.token, "content-type": "application/json" }, body: JSON.stringify({ query: q, focus: "web", maxResults: 8 }), timeoutMs: RICK_BRIDGE_TIMEOUT_MS });
      const hits = (j.results || []).filter((r) => r.url && r.source === "ollama").map((r) => ({ title: r.title || r.url, url: r.url, snippet: stripTags(r.snippet || ""), date: r.date || null }));
      if (!hits.length && /^not set up/.test(String(j.sources?.ollama || ""))) { const err = new Error("Rick has no Ollama search key either, so the open web was not searched"); err.plain = true; throw err; }
      return hits;
    },
  },
  ollama: {
    weight: 1.15,
    needsKey: true,
    async run(q, { fetch, key }) {
      const j = await getJson(fetch, "https://ollama.com/api/web_search", { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify({ query: q, max_results: 8 }) });
      return (j.results || []).filter((r) => r.url).map((r) => ({ title: r.title || r.url, url: r.url, snippet: stripTags(r.content || ""), date: null }));
    },
  },
};

/** The Ollama search key. Morty's OLLAMA_API_KEY is a local placeholder, so a dedicated variable wins and placeholders are ignored. */
/**
 * Rick's server as the open-web searcher for an assistant without a key (Morty). Needs Rick's internal token file on this
 * PC and must not be Rick himself (RICK_WEB_SEARCH_SELF=1 marks Rick's own process). Returns { url, token } or null.
 */
export function rickSearchBridge(env = process.env, readFile = (f) => fs.readFileSync(f, "utf8")) {
  if (env.RICK_WEB_SEARCH_SELF === "1" || env.WEB_SEARCH_VIA_RICK === "0") return null;
  const file = env.RICK_INTERNAL_TOKEN_FILE || "/home/omni/rick-canonical-runtime/control-center/data/internal-token.txt";
  try {
    const token = readFile(file).trim();
    return token ? { url: (env.RICK_INTERNAL_URL || "http://127.0.0.1:8788").replace(/\/$/, ""), token } : null;
  } catch {
    return null;
  }
}

export function ollamaSearchKey(env = process.env) {
  const k = env.OLLAMA_SEARCH_API_KEY || env.OLLAMA_API_KEY || "";
  return k && !/^local/i.test(k) && k.length >= 16 ? k : null;
}

const WEB_PLATFORM_HINT = /\b(css|html|dom|fetch|abortcontroller|abortsignal|indexeddb|localstorage|service ?worker|web ?worker|websocket|webrtc|canvas|webgl|intersectionobserver|mutationobserver|flexbox|grid|media query|aria|event ?listener|promise|regexp|url(searchparams)?|formdata|blob|clipboard|geolocation|web api|javascript|js)\b/i;
const CODE_HINT = /\b(error|exception|traceback|undefined|null pointer|segfault|stack trace|npm|pip|import|function|async|regex|api|sdk|typescript|javascript|python|java|kotlin|rust|golang|sql|docker|git|bash|linux|cannot find|failed to|how to)\b|[{}();=<>]|::|\.[a-z]{2,4}\b/i;
const SECURITY_HINT = /\b(cve|exploit|vulnerab|rce|xss|sqli|sql injection|privilege escalation|payload|metasploit|nmap|pentest|ctf|malware|ransomware|zero.?day|advisory|patch tuesday)\b/i;
const RESEARCH_HINT = /\b(paper|arxiv|study|research|preprint|survey of|state of the art)\b/i;
const ADVISORY_ID = /\b(?:CVE-\d{4}-\d{4,7}|GHSA(?:-[a-z0-9]{4}){3}|PYSEC-\d{4}-\d+|RUSTSEC-\d{4}-\d+|GO-\d{4}-\d+)\b/i;
const PACKAGE_LIKE = /^[@A-Za-z0-9._/-]{2,60}$/;

/** Pure. Which tier-1 sources answer this query. */
export function routeQuery(query, focus = "auto") {
  const q = query.trim();
  if (ADVISORY_ID.test(q)) return ["nvd", "osv", "github"].filter((s) => s !== "nvd" || /CVE-/i.test(q));
  if (focus === "facts") return ["wikipedia", "duckduckgo"];
  if (focus === "code") return ["stackexchange", "github", "hackernews", ...(PACKAGE_LIKE.test(q) ? ["npm", "pypi"] : ["npm"]), ...(WEB_PLATFORM_HINT.test(q) ? ["mdn"] : [])];
  if (focus === "security") return ["nvd", "github", "stackexchange", "hackernews"];
  if (focus === "research") return ["arxiv", "wikipedia"];
  if (focus === "web") return ["wikipedia", "duckduckgo"];
  if (PACKAGE_LIKE.test(q) && !/\s/.test(q)) return ["npm", "pypi", "github", "wikipedia", "duckduckgo"];
  if (SECURITY_HINT.test(q)) return ["nvd", "github", "stackexchange", "hackernews", "wikipedia"];
  if (RESEARCH_HINT.test(q)) return ["arxiv", "wikipedia", "hackernews"];
  if (CODE_HINT.test(q)) return ["stackexchange", "github", "hackernews", "wikipedia", ...(WEB_PLATFORM_HINT.test(q) ? ["mdn"] : [])];
  return ["wikipedia", "duckduckgo", "hackernews"];
}

const STOP = new Set("a an and are as at be but by can did do does for from how i in is it its me my of on or should than that the their there this to was were what when where which who whom whose why will with would you your about into out up vs versus work works working use using get best way ways latest new news".split(" "));
const allTerms = (s) => [...new Set(s.toLowerCase().match(/[a-z0-9][a-z0-9._+#-]{1,}/g) || [])];
/** The words that carry the meaning. Falls back to every word when the query is all filler. */
const terms = (s) => {
  const all = allTerms(s);
  const kept = all.filter((t) => !STOP.has(t));
  return kept.length ? kept : all;
};
/** Pure. Keyword form of a plain-English question for sources that match words, not meaning. Short or code-like queries pass through untouched. */
export function keywordQuery(q) {
  const words = q.trim().split(/\s+/);
  if (words.length < 4 || /[{}();=<>:"']/.test(q)) return q.trim();
  const kept = words.filter((w) => !STOP.has(w.toLowerCase().replace(/[^a-z0-9]/g, "")));
  return kept.length >= 2 ? kept.join(" ").replace(/[?!.,]+$/, "") : q.trim();
}

/** Pure. Dedupe by URL, score by term match, source trust and freshness, keep each source to a few hits so one cannot flood the list. */
export function mergeAndRank(query, bySource, { max = 8, now = new Date() } = {}) {
  const want = terms(query);
  const seen = new Map();
  for (const [source, hits] of Object.entries(bySource)) {
    hits.slice(0, 6).forEach((h, i) => {
      if (!h?.url || !h.title) return;
      const key = h.url.replace(/^https?:\/\/(www\.)?/, "").replace(/[/#?]+$/, "").toLowerCase();
      const title = h.title.toLowerCase();
      const body = (h.snippet || "").toLowerCase();
      const match = want.length ? want.reduce((n, t) => n + (title.includes(t) ? 2 : 0) + (body.includes(t) ? 1 : 0), 0) / (want.length * 3) : 0;
      if (!RANKED_SOURCES.has(source) && want.length >= 2 && match < MIN_MATCH) return;
      const ageDays = h.date ? (now.getTime() - new Date(h.date).getTime()) / 86_400_000 : null;
      const fresh = ageDays == null ? 0 : ageDays < 90 ? 0.15 : ageDays < 730 ? 0.07 : 0;
      // The page that IS the thing asked about (its title is made of the query's own words) beats pages that merely mention it.
      const titleTerms = terms(title.replace(/\(npm\)|\(pypi\)|\(cvss[^)]*\)/g, "").replace(/\b\d+(\.\d+)+\S*/g, ""));
      const exact = titleTerms.length ? titleTerms.filter((t) => want.includes(t)).length / titleTerms.length : 0;
      const score = match * 2 + exact * 1.5 + (SOURCES[source]?.weight ?? 1) * 0.6 + fresh + (0.3 - i * 0.1);
      const prev = seen.get(key);
      if (!prev || score > prev.score) seen.set(key, { ...h, snippet: clip(h.snippet || ""), source, score });
    });
  }
  const perSource = {};
  return [...seen.values()]
    .sort((a, b) => b.score - a.score)
    .filter((r) => (perSource[r.source] = (perSource[r.source] || 0) + 1) <= PER_SOURCE_CAP)
    .slice(0, max);
}

/** Expands an IPv6 text form to 8 hex groups (lower-case), or null when it is not IPv6. */
function v6Groups(ip) {
  let v = String(ip).toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  // an embedded dotted IPv4 tail (::ffff:127.0.0.1) becomes two hex groups
  const tail = /:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(v);
  if (tail) { const o = tail[1].split(".").map(Number); if (o.some((n) => n > 255)) return null; v = `${v.slice(0, tail.index + 1)}${((o[0] << 8) | o[1]).toString(16)}:${((o[2] << 8) | o[3]).toString(16)}`; }
  if (!net.isIPv6(v)) return null;
  const halves = v.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = halves.length === 2 ? 8 - left.length - right.length : 0;
  const groups = [...left, ...Array(Math.max(0, fill)).fill("0"), ...right].map((g) => parseInt(g || "0", 16));
  return groups.length === 8 ? groups : null;
}
export function isPrivateAddress(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
  }
  const g = v6Groups(ip);
  if (!g) return true; // not an address we understand: refuse
  const isZero = (from, to) => g.slice(from, to).every((x) => x === 0);
  const v4 = (hi, lo) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  if (isZero(0, 5) && g[5] === 0xffff) return isPrivateAddress(v4(g[6], g[7])); // IPv4-mapped, in any spelling (hex groups or dotted)
  if (isZero(0, 6)) return true; // :: , ::1 and IPv4-compatible ::a.b.c.d
  if (g[0] === 0x64 && g[1] === 0xff9b && isZero(2, 6)) return isPrivateAddress(v4(g[6], g[7])); // NAT64 64:ff9b::/96
  if (g[0] === 0x2002) return isPrivateAddress(v4(g[1], g[2])); // 6to4 2002::/16 carries an IPv4
  const top = g[0];
  return (top & 0xfe00) === 0xfc00 || (top & 0xffc0) === 0xfe80 || (top & 0xffc0) === 0xfec0 || (top & 0xff00) === 0xff00 || (top & 0xffff) === 0x0100; // ULA, link-local, site-local, multicast, discard
}

/**
 * A public http(s) address only: deep read must never be steered at this PC, the 3090 or the LAN by a search result.
 * Known residual: the name is resolved here and again by fetch (a 0-TTL hostile record could change in between); the
 * routes it could then reach are read-only GETs, and Rick's internal routes need a token header, so this is accepted.
 */
export async function assertPublicUrl(raw, lookup = dns.lookup) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw new Error("not a URL");
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("only http(s) pages are read");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (/^localhost$|\.localhost$|\.local$|\.internal$/i.test(host)) throw new Error("local address refused");
  const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) throw new Error("private or local address refused");
  return u;
}

/** Pure. The readable text of an HTML page: no scripts, styles, menus or footers. */
export function readableText(html) {
  const main = html.match(/<(article|main)\b[\s\S]*?<\/\1>/i)?.[0] || html;
  return stripTags(
    main
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(script|style|noscript|svg|nav|header|footer|aside|form|iframe)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<\/(p|div|li|h[1-6]|tr|section|br)>/gi, " "),
  );
}

async function deepRead(url, { fetch, lookup }) {
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    // eslint-disable-next-line no-await-in-loop
    await assertPublicUrl(current, lookup);
    // eslint-disable-next-line no-await-in-loop
    const res = await fetch(current, { redirect: "manual", headers: { "user-agent": UA, accept: "text/html,text/plain" }, signal: AbortSignal.timeout(10_000) });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      current = new URL(res.headers.get("location"), current).href;
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (!/text\/(html|plain)|xhtml/i.test(res.headers.get("content-type") || "")) throw new Error("not a text page");
    // eslint-disable-next-line no-await-in-loop
    const body = (await res.text()).slice(0, DEEP_MAX_BYTES);
    return clip(readableText(body), DEEP_CHARS);
  }
  throw new Error("too many redirects");
}

const KEYWORD_SOURCES = new Set(["wikipedia", "hackernews", "github", "npm", "nvd", "arxiv", "stackexchange", "mdn"]);
/** A hit must share at least this much of the query's meaning-carrying words, or it is noise (Ollama's own ranking is trusted as is). */
const MIN_MATCH = 0.34;
/** Sources that rank by meaning themselves (a real search engine behind them): their hits are kept even when the words differ. */
const RANKED_SOURCES = new Set(["ollama", "rick"]); // MDN's search is keyword-ish: its hits must match the query like the others
const cache = new Map();
const health = {};
/** Which sources are working, backing off or failing, for a status line or a health page. */
export const sourceHealth = () => JSON.parse(JSON.stringify(health));
export function resetWebSearchState() {
  cache.clear();
  for (const k of Object.keys(health)) delete health[k];
}

async function runSource(name, query, ctx) {
  const h = (health[name] ||= { ok: 0, failed: 0, backoffUntil: 0, last: "never used" });
  if (h.backoffUntil > ctx.now.getTime()) return { name, hits: [], status: `skipped (rate limited until ${new Date(h.backoffUntil).toISOString().slice(11, 16)}Z)` };
  try {
    const kw = KEYWORD_SOURCES.has(name) ? keywordQuery(query) : query;
    let hits = await SOURCES[name].run(kw, ctx);
    // These sources need every word to match, so a long question finds nothing: try once more with its three most specific words.
    const words = kw.split(/\s+/);
    if (!hits.length && KEYWORD_SOURCES.has(name) && words.length > 3) {
      const core = [...words].sort((a, b) => b.length - a.length).slice(0, 3);
      hits = await SOURCES[name].run(words.filter((w) => core.includes(w)).join(" "), ctx);
    }
    h.ok += 1;
    h.last = `ok ${ctx.now.toISOString()}`;
    return { name, hits, status: `${hits.length} result${hits.length === 1 ? "" : "s"}` };
  } catch (e) {
    h.failed += 1;
    // 429 is a rate limit everywhere; 403 means that only at GitHub and NVD (their limit answer) — from Rick it means a refused token
    const limited = e.status === 429 || (e.status === 403 && (name === "github" || name === "nvd"));
    if (limited) h.backoffUntil = ctx.now.getTime() + BACKOFF_MS;
    const why = limited ? "rate limited" : e.plain ? e.message : e.name === "TimeoutError" || e.name === "AbortError" ? "timed out" : e.status === 403 && name === "rick" ? "Rick refused the token (HTTP 403); restart Morty so he reads Rick's current token" : String(e.message || e).slice(0, 80);
    h.last = `failed (${why}) ${ctx.now.toISOString()}`;
    return { name, hits: [], status: `FAILED: ${why}` };
  }
}

/**
 * The whole search. Returns { results, sources, text }.
 * opts: { query, focus?, maxResults?, deep? }; deps (tests only): { fetch, env, now, lookup }.
 */
export async function webSearch(opts, deps = {}) {
  const query = String(opts?.query || "").trim().slice(0, 400);
  if (!query) return { results: [], sources: {}, text: "error: query is required" };
  const focus = FOCUSES.includes(opts.focus) ? opts.focus : "auto";
  const max = Math.min(Math.max(Number(opts.maxResults) || 8, 1), 12);
  const deep = opts.deep === true;
  const now = deps.now ?? new Date();
  const env = deps.env ?? process.env;
  const ctx = { fetch: deps.fetch ?? globalThis.fetch, lookup: deps.lookup ?? dns.lookup, now, key: ollamaSearchKey(env), rick: null };
  if (!ctx.key) ctx.rick = rickSearchBridge(env, deps.readFile);
  // the open-web source for this assistant: Ollama with its own key, or Rick's server on this PC, or nothing
  const openWeb = ctx.key ? "ollama" : ctx.rick ? "rick" : null;

  const cacheKey = JSON.stringify([query.toLowerCase(), focus, max, deep]);
  const hit = cache.get(cacheKey);
  if (hit && now.getTime() - hit.at < CACHE_TTL_MS) return { ...hit.value, text: `${hit.value.text}\n(served from cache, ${Math.round((now.getTime() - hit.at) / 60_000)} min old)` };

  const tier1 = routeQuery(query, focus);
  const wave = [...tier1, ...(focus === "web" && openWeb ? [openWeb] : [])];
  const done = await Promise.all(wave.map((n) => runSource(n, query, ctx)));
  const bySource = Object.fromEntries(done.map((d) => [d.name, d.hits]));
  const sources = Object.fromEntries(done.map((d) => [d.name, d.status]));
  let results = mergeAndRank(query, bySource, { max, now });

  // Tier 2: the open web, when asked for (above) or when the free sources came back thin.
  if (!(openWeb && openWeb in sources)) {
    if (results.length < THIN_RESULTS || focus === "web") {
      if (openWeb) {
        const d = await runSource(openWeb, query, ctx);
        bySource[openWeb] = d.hits;
        sources[openWeb] = d.status;
        results = mergeAndRank(query, bySource, { max, now });
      } else {
        sources.ollama = "not set up (no Ollama search key in OLLAMA_SEARCH_API_KEY and Rick's server is not reachable on this PC), so the open web was not searched";
      }
    }
  }

  if (deep) {
    await Promise.all(
      results.slice(0, DEEP_PAGES).map(async (r) => {
        try {
          r.page = await deepRead(r.url, ctx);
        } catch (e) {
          r.pageError = String(e.message || e).slice(0, 80);
        }
      }),
    );
  }

  const lines = results.map((r, i) => {
    const head = `[${i + 1}] ${r.title}\n    ${r.url}\n    ${r.source}${r.date ? `, ${r.date}` : ""}: ${r.snippet}`;
    return r.page ? `${head}\n    PAGE TEXT: ${r.page}` : r.pageError ? `${head}\n    (page not read: ${r.pageError})` : head;
  });
  const status = `Sources: ${Object.entries(sources).map(([n, s]) => `${n} ${s}`).join("; ")}`;
  const text = `${results.length ? lines.join("\n") : `No results for "${query}".`}\n${status}`;
  const value = { results, sources, text };
  // A search where every source failed is not cached: the next try should really try again.
  if (Object.values(sources).some((s) => !/^FAILED|^skipped|^not set up/.test(s))) cache.set(cacheKey, { at: now.getTime(), value });
  return value;
}
