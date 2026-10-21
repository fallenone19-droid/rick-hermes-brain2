#!/usr/bin/env node
/**
 * Re-checks every link in the reference libraries (RickVault/07 Knowledge/References/*.md): each must answer 200 after redirects.
 *   node scripts/rick-reference-links.mjs [--root <repo>]
 * Pexels and Pixabay block scripts (403) but open in a browser, so a 403 from those two hosts is accepted. Exit 1 when any other link fails.
 */
import fs from "node:fs";
import path from "node:path";

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : d; };
const root = path.resolve(arg("root", path.join(path.dirname(new URL(import.meta.url).pathname), "..")));
const dir = path.join(root, "RickVault", "07 Knowledge", "References");
const BOT_BLOCKED = /^https:\/\/(www\.)?(pexels\.com|pixabay\.com)\//;
const urls = new Map();
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".md") && x !== "README.md")) {
  for (const m of fs.readFileSync(path.join(dir, f), "utf8").matchAll(/^- \[[^\]]+\]\((https:\/\/\S+)\)/gm)) urls.set(m[1], f);
}
let bad = 0;
const queue = [...urls.keys()];
async function worker() {
  for (let u = queue.shift(); u; u = queue.shift()) {
    let status = 0;
    try {
      const r = await fetch(u, { redirect: "follow", signal: AbortSignal.timeout(25_000), headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) RickReferenceCheck" } });
      status = r.status;
    } catch (e) {
      status = -1;
    }
    const ok = status === 200 || (status === 403 && BOT_BLOCKED.test(u));
    if (!ok) { bad++; console.log(`FAIL ${status} ${u} (${urls.get(u)})`); }
  }
}
await Promise.all(Array.from({ length: 8 }, worker));
console.log(`REFERENCE_LINKS=${bad ? "FAIL" : "PASS"} ${urls.size} links, ${bad} failing`);
process.exit(bad ? 1 : 0);
