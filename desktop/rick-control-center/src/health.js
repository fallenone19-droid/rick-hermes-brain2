/**
 * Health check helpers for http://127.0.0.1:8788/api/health
 */
"use strict";

const walls = require("./walls");

function healthUrl() {
  return `${walls.CONTROL_CENTER_ORIGIN}${walls.CONTROL_CENTER_HEALTH_PATH}`;
}

function isCanonicalHealthPayload(body) {
  if (!body || typeof body !== "object") return false;
  if (body.ok !== true) return false;
  if (body.service !== "rick-control-center") return false;
  if (body.status && body.status !== "ok") return false;
  return true;
}

function classifyHealthResponse(statusCode, body) {
  if (statusCode === 200 && isCanonicalHealthPayload(body)) {
    return { healthy: true, code: "HEALTHY", body };
  }
  if (statusCode === 200) {
    return { healthy: false, code: "UNRELATED_OR_MALFORMED", body };
  }
  return { healthy: false, code: "UNHEALTHY", statusCode, body };
}

async function fetchHealth(fetchImpl = globalThis.fetch, timeoutMs = 2000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(healthUrl(), {
      method: "GET",
      signal: ctrl.signal,
      headers: { Accept: "application/json" },
    });
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    return classifyHealthResponse(res.status, body);
  } catch (err) {
    return {
      healthy: false,
      code: "UNREACHABLE",
      error: String(err && err.name === "AbortError" ? "timeout" : err.message || err),
    };
  } finally {
    clearTimeout(t);
  }
}

async function waitForHealth(opts = {}) {
  const {
    fetchImpl = globalThis.fetch,
    timeoutMs = 60_000,
    intervalMs = 500,
  } = opts;
  const started = Date.now();
  let last = null;
  while (Date.now() - started < timeoutMs) {
    last = await fetchHealth(fetchImpl, Math.min(2000, intervalMs * 2));
    if (last.healthy) return last;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return { healthy: false, code: "HEALTH_TIMEOUT", last };
}

module.exports = {
  healthUrl,
  isCanonicalHealthPayload,
  classifyHealthResponse,
  fetchHealth,
  waitForHealth,
};
