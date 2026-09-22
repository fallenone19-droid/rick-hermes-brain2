#!/usr/bin/env node
/**
 * Download pinned official Linux x64 Node tarball + verify SHA-256.
 * Does NOT commit the binary — output is gitignored.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import https from "node:https";
import { fileURLToPath } from "node:url";

const VERSION = "22.23.2";
const TARBALL = `node-v${VERSION}-linux-x64.tar.xz`;
const BASE = `https://nodejs.org/dist/v${VERSION}`;
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT_DIR = path.join(ROOT, "resources", "node-linux");
const OUT = path.join(OUT_DIR, TARBALL);

function get(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return resolve(get(res.headers.location));
        }
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode} for ${url}`));
          return;
        }
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve(Buffer.concat(chunks)));
      })
      .on("error", reject);
  });
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  if (fs.existsSync(OUT) && process.env.RICK_DESKTOP_FORCE_NODE_FETCH !== "1") {
    console.log(`ok  already present ${OUT}`);
    return;
  }
  console.log(`fetch ${BASE}/SHASUMS256.txt`);
  const sums = (await get(`${BASE}/SHASUMS256.txt`)).toString("utf8");
  const line = sums.split("\n").find((l) => l.includes(TARBALL));
  if (!line) throw new Error(`SHA line missing for ${TARBALL}`);
  const expected = line.trim().split(/\s+/)[0];
  console.log(`fetch ${BASE}/${TARBALL}`);
  const buf = await get(`${BASE}/${TARBALL}`);
  const actual = crypto.createHash("sha256").update(buf).digest("hex");
  if (actual !== expected) {
    throw new Error(`SHA mismatch expected=${expected} actual=${actual}`);
  }
  fs.writeFileSync(OUT, buf);
  fs.writeFileSync(
    path.join(OUT_DIR, "NODE_RUNTIME_MANIFEST.json"),
    JSON.stringify(
      {
        version: VERSION,
        tarball: TARBALL,
        sha256: actual,
        source: `${BASE}/${TARBALL}`,
        fetchedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
  );
  console.log(`ok  wrote ${OUT}`);
  console.log(`ok  sha256 ${actual}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
