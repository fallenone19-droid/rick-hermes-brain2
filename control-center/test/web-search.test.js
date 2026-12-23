// web_search: routing, ranking, honest failure reporting, the Ollama fallback, the cache and the private-address block.
// No network: every source is answered by a scripted fetch.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { assertPublicUrl, keywordQuery, mergeAndRank, ollamaSearchKey, readableText, resetWebSearchState, routeQuery, sourceHealth, webSearch } from "../lib/web-search.js";

beforeEach(() => resetWebSearchState());

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const publicLookup = async () => [{ address: "93.184.216.34" }];
/** A fetch that answers by host; `calls` records every URL asked for. */
function fakeFetch(routes) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url: String(url), init });
    const host = new URL(url).hostname;
    const r = routes[host];
    if (!r) return json({}, 404);
    return typeof r === "function" ? r(String(url), init) : r;
  };
  fn.calls = calls;
  return fn;
}
const wiki = (...titles) => json({ query: { search: titles.map((t) => ({ title: t, snippet: `${t} is a thing`, timestamp: "2026-12-01T00:00:00Z" })) } });
const KEY = "k".repeat(32);

test("routing: an advisory id goes to the vulnerability sources, a package name to the registries", () => {
  assert.deepEqual(routeQuery("CVE-2021-44228"), ["nvd", "osv", "github"]);
  assert.deepEqual(routeQuery("GHSA-jfh8-c2jp-5v3q"), ["osv", "github"]);
  assert.ok(routeQuery("express").includes("npm") && routeQuery("express").includes("pypi"));
  assert.ok(routeQuery("TypeError: x is not a function").includes("stackexchange"));
  assert.ok(routeQuery("nmap exploit for smb").includes("nvd"));
  assert.deepEqual(routeQuery("who was Ada Lovelace"), ["wikipedia", "duckduckgo", "hackernews"]);
  assert.deepEqual(routeQuery("anything", "research"), ["arxiv", "wikipedia"]);
});

test("a plain-English question is reduced to its keywords; short and code-like queries are left alone", () => {
  assert.equal(keywordQuery("how does https certificate pinning work"), "https certificate pinning");
  assert.equal(keywordQuery("express"), "express");
  assert.equal(keywordQuery("TypeError: x is not a function (reading map)"), "TypeError: x is not a function (reading map)");
});

test("ranking: the page that is the thing asked about comes first, duplicates collapse, noise is dropped", () => {
  const out = mergeAndRank("ada lovelace", {
    wikipedia: [
      { title: "Ada Lovelace Award", url: "https://en.wikipedia.org/wiki/Ada_Lovelace_Award", snippet: "an award named for Ada Lovelace" },
      { title: "Ada Lovelace", url: "https://en.wikipedia.org/wiki/Ada_Lovelace", snippet: "English mathematician Ada Lovelace" },
    ],
    hackernews: [
      { title: "Ada Lovelace", url: "https://www.en.wikipedia.org/wiki/Ada_Lovelace/", snippet: "same page again about ada lovelace" },
      { title: "Show HN: a ride price app", url: "https://example.com/rides", snippet: "compare prices" },
    ],
  });
  assert.equal(out[0].title, "Ada Lovelace");
  assert.equal(out.filter((r) => /wiki\/Ada_Lovelace\/?$/.test(r.url)).length, 1);
  assert.ok(!out.some((r) => r.url.includes("example.com/rides")));
});

test("one source cannot flood the list", () => {
  const many = Array.from({ length: 6 }, (_, i) => ({ title: `nmap guide ${i}`, url: `https://a.example/${i}`, snippet: "nmap" }));
  assert.equal(mergeAndRank("nmap guide", { github: many }).length, 3);
});

test("a failed source is named as FAILED and the others still answer", async () => {
  const fetch = fakeFetch({
    "en.wikipedia.org": wiki("Ada Lovelace"),
    "api.duckduckgo.com": json({}, 500),
    "hn.algolia.com": json({ hits: [] }),
  });
  const r = await webSearch({ query: "ada lovelace" }, { fetch, env: {} });
  assert.equal(r.results[0].title, "Ada Lovelace");
  assert.match(r.sources.duckduckgo, /^FAILED: HTTP 500/);
  assert.match(r.text, /duckduckgo FAILED/);
});

test("thin free results fall back to Ollama when a key is set, and say so plainly when it is not", async () => {
  const routes = {
    "en.wikipedia.org": wiki(),
    "api.duckduckgo.com": json({}),
    "hn.algolia.com": json({ hits: [] }),
    "ollama.com": (url, init) => {
      assert.equal(init.headers.authorization, `Bearer ${KEY}`);
      assert.equal(JSON.parse(init.body).query, "obscure blog topic");
      return json({ results: [{ title: "A blog", url: "https://blog.example/post", content: "obscure blog topic explained" }] });
    },
  };
  const withKey = await webSearch({ query: "obscure blog topic" }, { fetch: fakeFetch(routes), env: { OLLAMA_SEARCH_API_KEY: KEY } });
  assert.equal(withKey.results[0].source, "ollama");
  resetWebSearchState();
  const fetch = fakeFetch(routes);
  const noKey = await webSearch({ query: "obscure blog topic" }, { fetch, env: { OLLAMA_API_KEY: "local-3090" } });
  assert.equal(noKey.results.length, 0);
  assert.match(noKey.text, /ollama not set up/);
  assert.ok(!fetch.calls.some((c) => c.url.includes("ollama.com")), "no request is sent without a real key");
});

test("the key: a dedicated variable wins, and a local placeholder is never sent anywhere", () => {
  assert.equal(ollamaSearchKey({ OLLAMA_API_KEY: "local-3090" }), null);
  assert.equal(ollamaSearchKey({ OLLAMA_API_KEY: KEY }), KEY);
  assert.equal(ollamaSearchKey({ OLLAMA_API_KEY: "x".repeat(20), OLLAMA_SEARCH_API_KEY: KEY }), KEY);
});

test("focus web asks Ollama even when the free sources have plenty", async () => {
  const fetch = fakeFetch({
    "en.wikipedia.org": wiki("Ubuntu", "Ubuntu version history", "Ubuntu Touch", "Ubuntu MATE"),
    "api.duckduckgo.com": json({}),
    "ollama.com": json({ results: [{ title: "Ubuntu news", url: "https://news.example/ubuntu", content: "ubuntu release" }] }),
  });
  const r = await webSearch({ query: "ubuntu", focus: "web" }, { fetch, env: { OLLAMA_SEARCH_API_KEY: KEY } });
  assert.ok(r.results.some((x) => x.source === "ollama"));
});

test("a rate-limited source is skipped for a while instead of being hammered", async () => {
  const fetch = fakeFetch({ "services.nvd.nist.gov": json({}, 429), "api.osv.dev": json({}, 404), "api.github.com": json({ items: [] }) });
  const first = await webSearch({ query: "CVE-2024-0001" }, { fetch, env: {} });
  assert.match(first.sources.nvd, /FAILED: rate limited/);
  const before = fetch.calls.filter((c) => c.url.includes("nvd.nist.gov")).length;
  const second = await webSearch({ query: "CVE-2024-0002" }, { fetch, env: {} });
  assert.match(second.sources.nvd, /^skipped \(rate limited/);
  assert.equal(fetch.calls.filter((c) => c.url.includes("nvd.nist.gov")).length, before);
  assert.ok(sourceHealth().nvd.failed >= 1);
});

test("a repeat search comes from the cache; a search where everything failed is not cached", async () => {
  const fetch = fakeFetch({ "en.wikipedia.org": wiki("Nmap"), "api.duckduckgo.com": json({}), "hn.algolia.com": json({ hits: [] }) });
  await webSearch({ query: "nmap tool" }, { fetch, env: {} });
  const n = fetch.calls.length;
  const again = await webSearch({ query: "NMAP tool" }, { fetch, env: {} });
  assert.equal(fetch.calls.length, n);
  assert.match(again.text, /served from cache/);
  resetWebSearchState();
  const dead = fakeFetch({ "en.wikipedia.org": json({}, 500), "api.duckduckgo.com": json({}, 500), "hn.algolia.com": json({}, 500) });
  await webSearch({ query: "something else" }, { fetch: dead, env: {} });
  const m = dead.calls.length;
  await webSearch({ query: "something else" }, { fetch: dead, env: {} });
  assert.ok(dead.calls.length > m);
});

test("deep read refuses this PC, the LAN, the 3090 and non-web addresses", async () => {
  for (const u of ["http://127.0.0.1:8790/chat", "http://192.168.0.1/", "http://10.10.10.5/", "http://100.66.64.8/", "http://localhost/x", "http://[::1]/", "file:///etc/passwd", "ftp://example.com/"]) {
    await assert.rejects(assertPublicUrl(u, publicLookup), /refused|only http/, u);
  }
  await assert.rejects(assertPublicUrl("http://looks-public.example/", async () => [{ address: "10.0.0.7" }]), /private or local/);
  assert.equal((await assertPublicUrl("https://example.com/a", publicLookup)).hostname, "example.com");
});

test("deep read adds page text, and a redirect to a private address is not followed", async () => {
  const routes = {
    "en.wikipedia.org": json({ query: { search: [{ title: "Good page", snippet: "good page text" }, { title: "Good page trap", snippet: "good page trap" }] } }),
    "api.duckduckgo.com": json({}),
    "hn.algolia.com": json({ hits: [] }),
  };
  const fetch = async (url, init) => {
    const u = String(url);
    if (u.includes("/wiki/Good_page_trap")) return new Response("", { status: 302, headers: { location: "http://127.0.0.1:8790/api/internal/ask" } });
    if (u.includes("/wiki/Good_page")) return new Response("<html><nav>menu</nav><article><p>The real article text.</p><script>evil()</script></article></html>", { status: 200, headers: { "content-type": "text/html" } });
    assert.ok(!u.includes("127.0.0.1"), "the private address must never be requested");
    return fakeFetch(routes)(url, init);
  };
  const r = await webSearch({ query: "good page", deep: true }, { fetch, env: {}, lookup: publicLookup });
  const good = r.results.find((x) => x.title === "Good page");
  const trap = r.results.find((x) => x.title === "Good page trap");
  assert.equal(good.page, "The real article text.");
  assert.match(trap.pageError, /private or local/);
});

test("readable text drops scripts, styles and menus", () => {
  assert.equal(readableText("<html><header>Site</header><main><h1>Title</h1><p>Body &amp; more.</p></main><footer>foot</footer><style>x{}</style></html>"), "Title Body & more.");
});

test("an empty query is an error, not a search", async () => {
  const fetch = fakeFetch({});
  assert.match((await webSearch({ query: "  " }, { fetch })).text, /^error: query is required/);
  assert.equal(fetch.calls.length, 0);
});

test("item 7: MDN answers web-platform questions; without a key the open web goes through Rick's loopback route; Rick himself never does", async () => {
  assert.ok(routeQuery("fetch abort signal timeout javascript").includes("mdn"));
  assert.ok(!routeQuery("python requests retry").includes("mdn"));
  const fetch = fakeFetch({
    "developer.mozilla.org": json({ documents: [{ mdn_url: "/en-US/docs/Web/API/AbortSignal", title: "AbortSignal", summary: "signal" }] }),
    "api.stackexchange.com": json({ items: [] }), "api.github.com": json({ items: [] }), "hn.algolia.com": json({ hits: [] }), "en.wikipedia.org": wiki(),
    "127.0.0.1": (url, init) => { assert.equal(init.headers["x-internal-token"], "tok123"); return json({ ok: true, results: [{ title: "Fresh blog post", url: "https://blog.example/abort", snippet: "abort signal timeout", source: "ollama" }, { title: "wiki dup", url: "https://en.wikipedia.org/wiki/X", snippet: "x", source: "wikipedia" }] }); },
  });
  const readFile = () => "tok123\n";
  const r = await webSearch({ query: "fetch abort signal timeout javascript" }, { fetch, env: {}, readFile });
  assert.match(r.results.map((x) => x.title).join("|"), /AbortSignal \(MDN\)/);
  assert.match(r.results.map((x) => x.title).join("|"), /Fresh blog post/, "thin free results → Rick's open web");
  assert.equal(r.results.some((x) => x.title === "wiki dup"), false, "only Rick's ollama hits are taken from the bridge");
  assert.match(r.text, /rick 1 result/);
  // Rick's own process: no bridge, honest note
  const r2 = await webSearch({ query: "fresh news about something" }, { fetch, env: { RICK_WEB_SEARCH_SELF: "1" }, readFile });
  assert.match(r2.sources.ollama, /not set up/);
  // no token file on this PC: same honest note, nothing thrown
  const r3 = await webSearch({ query: "other fresh news" }, { fetch, env: {}, readFile: () => { throw new Error("ENOENT"); } });
  assert.match(r3.sources.ollama, /not set up/);
});
