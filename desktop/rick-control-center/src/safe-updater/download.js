/**
 * Staged download — never executes; incomplete files stay .partial.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const https = require("node:https");
const { URL } = require("node:url");

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

/**
 * Download URL to stagingDir/fileName.partial then rename on success.
 * Supports opts.fetchImpl for tests: async (url) => Buffer | { error }
 * Supports opts.signalAbortAfterBytes for interrupted-download tests.
 */
async function downloadToStaging(opts = {}) {
  const stagingDir = opts.stagingDir;
  const fileName = opts.fileName;
  const url = opts.url;
  if (!stagingDir || !fileName || !url) {
    return { ok: false, code: "DOWNLOAD_ARGS", message: "stagingDir, fileName, url required" };
  }
  ensureDir(stagingDir);
  const partialPath = path.join(stagingDir, `${fileName}.partial`);
  const finalPath = path.join(stagingDir, fileName);

  // Never leave a prior unverified final sitting as "ready"
  if (fs.existsSync(finalPath) && opts.overwrite !== false) {
    fs.rmSync(finalPath, { force: true });
  }
  if (fs.existsSync(partialPath)) {
    fs.rmSync(partialPath, { force: true });
  }

  let buf;
  if (typeof opts.fetchImpl === "function") {
    try {
      const result = await opts.fetchImpl(url, opts);
      if (result && result.error) {
        return {
          ok: false,
          code: result.code || "DOWNLOAD_FAILED",
          message: result.error,
          partialPath,
        };
      }
      buf = Buffer.isBuffer(result) ? result : Buffer.from(result || "");
    } catch (e) {
      return {
        ok: false,
        code: "DOWNLOAD_FAILED",
        message: e instanceof Error ? e.message : String(e),
        partialPath,
      };
    }
  } else {
    const fetched = await httpGetBuffer(url, opts);
    if (!fetched.ok) {
      return { ...fetched, partialPath };
    }
    buf = fetched.buffer;
  }

  if (opts.signalAbortAfterBytes != null) {
    const n = Number(opts.signalAbortAfterBytes);
    if (buf.length > n) {
      fs.writeFileSync(partialPath, buf.subarray(0, n));
      return {
        ok: false,
        code: "DOWNLOAD_INTERRUPTED",
        message: "Download interrupted before completion",
        partialPath,
        bytesWritten: n,
        executed: false,
      };
    }
  }

  fs.writeFileSync(partialPath, buf);
  // Atomic promote to non-partial name — still NOT verified/executable yet.
  fs.renameSync(partialPath, finalPath);
  return {
    ok: true,
    code: "DOWNLOADED_STAGED",
    filePath: finalPath,
    partialPath,
    size: buf.length,
    executed: false,
    verified: false,
  };
}

function httpGetBuffer(urlString, opts = {}) {
  return new Promise((resolve) => {
    let parsed;
    try {
      parsed = new URL(urlString);
    } catch {
      resolve({ ok: false, code: "DOWNLOAD_URL", message: "Invalid URL" });
      return;
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      resolve({
        ok: false,
        code: "DOWNLOAD_PROTOCOL",
        message: "Only http(s) allowed",
      });
      return;
    }
    // Production release feeds should be https; allow http only when opts.allowHttp
    if (parsed.protocol === "http:" && opts.allowHttp !== true) {
      resolve({
        ok: false,
        code: "DOWNLOAD_INSECURE",
        message: "Refusing non-HTTPS download (fail closed)",
      });
      return;
    }
    const lib = parsed.protocol === "https:" ? https : http;
    const req = lib.get(urlString, { timeout: opts.timeoutMs || 60_000 }, (res) => {
      if (res.statusCode && res.statusCode >= 400) {
        res.resume();
        resolve({
          ok: false,
          code: "DOWNLOAD_HTTP",
          message: `HTTP ${res.statusCode}`,
        });
        return;
      }
      const chunks = [];
      let total = 0;
      const max = opts.maxBytes || 512 * 1024 * 1024;
      res.on("data", (c) => {
        total += c.length;
        if (total > max) {
          req.destroy();
          resolve({ ok: false, code: "DOWNLOAD_TOO_LARGE", message: "Artifact too large" });
          return;
        }
        chunks.push(c);
      });
      res.on("end", () => {
        resolve({ ok: true, buffer: Buffer.concat(chunks) });
      });
      res.on("error", (e) => {
        resolve({ ok: false, code: "DOWNLOAD_STREAM", message: String(e.message || e) });
      });
    });
    req.on("error", (e) => {
      resolve({ ok: false, code: "DOWNLOAD_FAILED", message: String(e.message || e) });
    });
    req.on("timeout", () => {
      req.destroy();
      resolve({ ok: false, code: "DOWNLOAD_TIMEOUT", message: "Download timed out" });
    });
  });
}

module.exports = {
  downloadToStaging,
  httpGetBuffer,
};
