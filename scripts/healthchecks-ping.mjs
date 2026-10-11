/**
 * Dead-man ping. healthchecks.io alerts Michael only when these pings stop.
 * The URL is a secret. Never print it, and never put it in the request body.
 */
import { readFileSync } from "node:fs";

const PING_URL = /^https:\/\/hc-ping\.com\/[A-Za-z0-9-]{8,}$/;

export function healthchecksPingUrl(env) {
  const url = String(env?.RICK_HEALTHCHECKS_PING_URL || "").trim();
  if (!PING_URL.test(url)) return "";
  return url;
}

export async function pingHealthchecks({ env, fetchImpl } = {}) {
  const url = healthchecksPingUrl(env || {});
  if (!url) return { ok: false, skipped: true, reason: "NO_URL" };
  const fetchFn = fetchImpl || globalThis.fetch;
  const response = await fetchFn(url, { method: "POST", body: "" });
  return { ok: Boolean(response && response.ok), skipped: false, status: response?.status ?? 0 };
}

function readHermesEnv() {
  const home = process.env.LOCALAPPDATA;
  if (!home) return {};
  const file = `${home.replace(/\\/g, "/")}/hermes/.env`;
  const env = {};
  try {
    const text = readFileSync(file, "utf8");
    for (const line of text.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!match) continue;
      env[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
  } catch {
    return {};
  }
  return env;
}

const isDirect = process.argv[1] && process.argv[1].endsWith("healthchecks-ping.mjs");
if (isDirect) {
  const env = { ...process.env, ...readHermesEnv() };
  const result = await pingHealthchecks({ env });
  if (result.skipped) console.log("HEALTHCHECKS_PING=SKIPPED_NO_URL");
  else console.log(`HEALTHCHECKS_PING=${result.ok ? "SENT" : "FAIL"}`);
}
