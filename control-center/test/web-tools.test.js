/**
 * read_docs (lib/web-tools.js): a page becomes readable text with headings and find-passages; npm and PyPI packages are
 * read from the registry; MDN lookups open the top document; private addresses and non-text pages are refused; nothing throws.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { READ_DOCS_TOOL, WEB_SEARCH_TOOL, headingsOf, passagesAround, readDocs } from "../lib/web-tools.js";

const html = (body, title = "Doc") => new Response(`<html><head><title>${title}</title><script>evil()</script></head><body><nav>menu menu</nav><main>${body}</main><footer>foot</footer></body></html>`, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const publicLookup = async () => [{ address: "93.184.216.34" }];
const routes = {
  "docs.example.com": html("<h1>Options</h1><p>intro text here</p><h2>base</h2><p>The base option sets the public path. Default is /.</p><h2>root</h2><p>Project root directory.</p>"),
  "registry.npmjs.org": (url) => (url.endsWith("/tiny-lib/latest") ? json({ name: "tiny-lib", version: "2.0.0", description: "a tiny lib", license: "MIT", repository: { url: "git+https://github.com/x/tiny-lib.git" }, homepage: "https://tiny.example" }) : json({}, 404)),
  "raw.githubusercontent.com": (url) => (url.endsWith("/x/tiny-lib/HEAD/README.md") ? new Response("# tiny-lib\n\nUse `tiny()` to do things.\n\n## Options\n\nretries: how many times to retry.", { status: 200, headers: { "content-type": "text/plain; charset=utf-8" } }) : json({}, 404)),
  "pypi.org": (url) => (url.includes("/requests/") ? json({ info: { name: "requests", version: "2.3", summary: "python http", license: "Apache-2.0", description: "Requests docs", project_urls: {} } }) : url.includes("/reqlite/") ? json({ info: { name: "reqlite", version: "1.2", summary: "tiny http", license_expression: "Apache-2.0", description: "Reqlite docs. Call get(url). Retries are configured with max_retries.", project_urls: { Documentation: "https://reqlite.readthedocs.io", Source: "https://github.com/x/reqlite" } } }) : json({}, 404)),
  "developer.mozilla.org": (url) => (url.includes("/api/v1/search") ? json({ documents: [{ mdn_url: "/en-US/docs/Web/API/AbortSignal", title: "AbortSignal", summary: "A signal object." }, { mdn_url: "/en-US/docs/Web/API/AbortController", title: "AbortController" }] }) : html("<h1>AbortSignal</h1><p>The AbortSignal interface represents a signal object. abort() cancels.</p>", "AbortSignal - Web APIs | MDN")),
  "bin.example.com": () => new Response("x", { status: 200, headers: { "content-type": "application/octet-stream" } }),
};
const fetchFake = async (url) => { const host = new URL(url).hostname; const r = routes[host]; return r ? (typeof r === "function" ? r(String(url)) : r.clone()) : json({}, 404); };
const deps = { fetch: fetchFake, lookup: publicLookup };

test("url: readable text with headings, menus and scripts gone; find returns passages; missing word says so", async () => {
  const out = await readDocs({ url: "https://docs.example.com/config" }, deps);
  assert.match(out, /^Doc\nhttps:\/\/docs\.example\.com\/config/); assert.match(out, /HEADINGS: # Options · ## base · ## root/); assert.match(out, /public path/); assert.doesNotMatch(out, /evil\(\)|menu menu|foot/);
  const found = await readDocs({ url: "https://docs.example.com/config", find: "base" }, deps);
  assert.match(found, /PASSAGES WITH "base" \(\d\):\n\[1\] .*base option sets the public path/);
  assert.match(await readDocs({ url: "https://docs.example.com/config", find: "zebra" }, deps), /"zebra" does not appear on this page\. Headings: Options · base · root/);
  assert.equal(headingsOf("<h2>A &amp; B</h2><h2>A &amp; B</h2><h4>no</h4>").length, 1);
  assert.deepEqual(passagesAround("aaa needle bbb needle ccc", "needle", { window: 6, max: 5 }).length, 2);
});

test("package: npm README and PyPI description from the registry, with license and docs links; mdn opens the top hit", async () => {
  const npm = await readDocs({ package: "tiny-lib" }, deps);
  assert.match(npm, /^tiny-lib 2\.0\.0 \(npm\) — a tiny lib\nhttps:\/\/www\.npmjs\.com\/package\/tiny-lib/); assert.match(npm, /License: MIT\nHomepage: https:\/\/tiny\.example\nSource: https:\/\/github\.com\/x\/tiny-lib\nREADME from x\/tiny-lib README.md on GitHub/); assert.match(npm, /retries: how many times to retry/);
  assert.match(await readDocs({ package: "requests" }, deps), /^requests 2\.3 \(PyPI\)/, "a lowercase name npm does not know falls back to PyPI");
  assert.match(await readDocs({ package: "tiny-lib", find: "retries" }, deps), /PASSAGES WITH "retries"/);
  const pip = await readDocs({ package: "reqlite", manager: "pip" }, deps);
  assert.match(pip, /reqlite 1\.2 \(PyPI\) — tiny http/); assert.match(pip, /License: Apache-2\.0\nDocs: https:\/\/reqlite\.readthedocs\.io/); assert.match(pip, /max_retries/);
  assert.match(await readDocs({ package: "Nope_Pkg" }, deps), /PyPI has no package named Nope_Pkg|npm has no package/);
  const mdn = await readDocs({ mdn: "abort signal" }, deps);
  assert.match(mdn, /^AbortSignal \(MDN\) — A signal object\.\nhttps:\/\/developer\.mozilla\.org\/en-US\/docs\/Web\/API\/AbortSignal/); assert.match(mdn, /Also on MDN:\n- AbortController/); assert.match(mdn, /abort\(\) cancels/);
});

test("refusals never throw: private and local addresses, non-text pages, bad names, nothing given", async () => {
  assert.match(await readDocs({ url: "http://127.0.0.1:8788/chat" }, deps), /error: could not read that \(local address refused|private or local address refused\)/);
  assert.match(await readDocs({ url: "http://100.66.64.8:11434/" }, deps), /private or local address refused/);
  assert.match(await readDocs({ url: "https://bin.example.com/x.bin" }, deps), /not a text page \(application\/octet-stream\)/);
  assert.match(await readDocs({ url: "file:///etc/passwd" }, deps), /only http\(s\) pages are read/);
  assert.match(await readDocs({ package: "../evil", manager: "npm" }, deps), /not a valid npm package name/);
  assert.match(await readDocs({}, deps), /error: give url, package/);
  assert.equal(READ_DOCS_TOOL.function.name, "read_docs"); assert.equal(WEB_SEARCH_TOOL.function.parameters.required[0], "query");
});
