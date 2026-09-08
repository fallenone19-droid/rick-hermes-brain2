/**
 * Allowlisted outbound HTTP for platform APIs — READ ONLY.
 * Secrets never logged.
 */
import http from "node:http";
import https from "node:https";
import { redactSecretsInText } from "../security.js";

const ALLOWED_HOSTS = new Set([
  "www.googleapis.com",
  "oauth2.googleapis.com",
  "youtube.googleapis.com",
  "graph.facebook.com",
  "graph.instagram.com",
  "open-api.tiktok.com",
  "open.tiktokapis.com",
  "business-api.tiktok.com",
  "openapi.etsy.com",
  "api.etsy.com",
  "googleads.googleapis.com",
]);

export function assertAllowedUrl(urlStr) {
  let u;
  try {
    u = new URL(urlStr);
  } catch {
    throw Object.assign(new Error("INVALID_RESPONSE: bad URL"), { code: "INVALID_RESPONSE" });
  }
  if (u.protocol !== "https:") {
    throw Object.assign(new Error("UNSUPPORTED: https only"), { code: "UNSUPPORTED" });
  }
  if (!ALLOWED_HOSTS.has(u.hostname)) {
    throw Object.assign(
      new Error(`UNSUPPORTED: host not allowlisted`),
      { code: "UNSUPPORTED" },
    );
  }
  return u;
}

/**
 * Bounded GET JSON. Never logs Authorization headers.
 * @returns {Promise<{status: number, json: any, headers: Record<string,string>}>}
 */
export function safeGetJson(urlStr, { headers = {}, timeoutMs = 15000 } = {}) {
  const u = assertAllowedUrl(urlStr);
  const lib = u.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const req = lib.request(
      urlStr,
      { method: "GET", headers: { Accept: "application/json", ...headers }, timeout: timeoutMs },
      (res) => {
        let body = "";
        res.on("data", (c) => (body += c));
        res.on("end", () => {
          const status = res.statusCode || 500;
          if (status === 401 || status === 403) {
            reject(Object.assign(new Error("AUTH_REQUIRED"), { code: status === 401 ? "TOKEN_EXPIRED" : "PERMISSION_DENIED", status }));
            return;
          }
          if (status === 429) {
            const retry = Number(res.headers["retry-after"] || 60);
            reject(Object.assign(new Error("RATE_LIMITED"), { code: "RATE_LIMITED", retryAfterSec: retry, status }));
            return;
          }
          if (status >= 400) {
            reject(
              Object.assign(
                new Error(`PROVIDER_ERROR: HTTP ${status} ${redactSecretsInText(body).slice(0, 120)}`),
                { code: "PROVIDER_ERROR", status },
              ),
            );
            return;
          }
          try {
            resolve({
              status,
              json: body ? JSON.parse(body) : {},
              headers: Object.fromEntries(
                Object.entries(res.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(",") : String(v || "")]),
              ),
            });
          } catch {
            reject(Object.assign(new Error("INVALID_RESPONSE"), { code: "INVALID_RESPONSE", status }));
          }
        });
      },
    );
    req.on("error", (e) =>
      reject(Object.assign(new Error(`NETWORK_ERROR: ${redactSecretsInText(e.message)}`), { code: "NETWORK_ERROR" })),
    );
    req.on("timeout", () => {
      req.destroy();
      reject(Object.assign(new Error("SYNC_TIMEOUT"), { code: "SYNC_TIMEOUT" }));
    });
    req.end();
  });
}

export { ALLOWED_HOSTS };
