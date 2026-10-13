import fs from "node:fs";
import path from "node:path";
import { buildMarketReport, renderMarketReportMarkdown } from "../src/lib/rick-market/report";

function hermesEnv(): Record<string, string> {
  const hermesRoot =
    process.env.HERMES_HOME || (process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "hermes") : "");
  const home = hermesRoot ? path.join(hermesRoot, ".env") : "";
  const out: Record<string, string> = {};
  if (!home || !fs.existsSync(home)) return out;
  for (const line of fs.readFileSync(home, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    out[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

async function fetchJson(url: string, headers?: Record<string, string>) {
  const res = await fetch(url, { headers });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

const env = hermesEnv();
const report = await buildMarketReport({
  youtubeKey: process.env.RICK_YOUTUBE_API_KEY || env.RICK_YOUTUBE_API_KEY || "",
  etsyKey: process.env.RICK_ETSY_API_KEY || env.RICK_ETSY_API_KEY || "",
  etsySharedSecret: process.env.RICK_ETSY_SHARED_SECRET || env.RICK_ETSY_SHARED_SECRET || "",
  youtubeFetch: (url) => fetchJson(url),
  etsyFetch: (url, headers) => fetchJson(url, headers),
  trendsFetch: async (url) => {
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 RickMarket" } });
    return { status: res.status, text: await res.text() };
  },
  pause: () => new Promise((resolve) => setTimeout(resolve, 1200)),
});

const vault =
  process.env.RICK_VAULT ||
  "/mnt/c/Users/falle/OneDrive/Desktop/RickVault";
const dir = path.join(vault, "07 Knowledge", "Skills");
fs.mkdirSync(dir, { recursive: true });
const markdown = renderMarketReportMarkdown(report);
fs.writeFileSync(path.join(dir, "real-market-data-report.md"), markdown);
fs.writeFileSync(path.join(dir, "real-market-data-report.json"), JSON.stringify(report, null, 2));
console.log(`MARKET_REPORT_ETSY=${report.etsy.status}`);
console.log(`MARKET_REPORT_YOUTUBE=${report.youtube.status}`);
console.log(`MARKET_REPORT_TRENDS=${report.trends.status}`);
console.log("MARKET_REPORT_KEYS_LOGGED=NEVER");
