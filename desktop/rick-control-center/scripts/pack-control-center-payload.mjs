#!/usr/bin/env node
/**
 * Pack Control Center application payload into desktop Electron resources.
 * Authorization: APPROVE_RICK_WINDOWS_DESKTOP_APP_RUNTIME_PAYLOAD_REPAIR
 * Commit identity: APPROVE_RICK_WINDOWS_DESKTOP_APP_PAYLOAD_COMMIT_IDENTITY_REPAIR
 *
 * Includes only runtime-required application files. Excludes data, secrets,
 * tests, node_modules, Git metadata, logs.
 *
 * Fail-closed: never emits CONTROL_CENTER_SOURCE_COMMIT=UNKNOWN.
 * Windows+WSL UNC builds resolve commit via WSL-native git (no safe.directory mute).
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const {
  resolveSourceCommit,
  validatePackagedCommitIdentity,
  assertNoWindowsGlobalGitMutation,
  UNKNOWN_SOURCE_COMMIT_ALLOWED,
} = require("../src/pack-source-commit.js");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DESKTOP_ROOT = path.dirname(__dirname);
const REPO_ROOT = path.resolve(DESKTOP_ROOT, "..", "..");
const CC_SRC = path.join(REPO_ROOT, "control-center");
const OUT_DIR = path.join(DESKTOP_ROOT, "resources", "control-center-payload");
const DESKTOP_PKG = JSON.parse(
  fs.readFileSync(path.join(DESKTOP_ROOT, "package.json"), "utf8"),
);

const INCLUDE_TOP = ["server.js", "package.json", "lib", "public", "migrations"];
const EXCLUDE_DIR_NAMES = new Set([
  "data",
  "test",
  "node_modules",
  ".git",
  "logs",
  "dist",
  "coverage",
]);
const EXCLUDE_FILE_NAMES = new Set([
  ".env",
  ".env.local",
  ".env.production",
  ".DS_Store",
]);
const EXCLUDE_FILE_SUFFIXES = [
  ".db",
  ".db-wal",
  ".db-shm",
  ".log",
  ".sqlite",
  ".sqlite3",
];

function shouldExclude(relPosix, isDir) {
  const parts = relPosix.split("/").filter(Boolean);
  for (const p of parts) {
    if (EXCLUDE_DIR_NAMES.has(p)) return true;
    if (p.startsWith(".env")) return true;
  }
  const base = parts[parts.length - 1] || "";
  if (EXCLUDE_FILE_NAMES.has(base)) return true;
  if (!isDir) {
    for (const suf of EXCLUDE_FILE_SUFFIXES) {
      if (base.endsWith(suf)) return true;
    }
  }
  return false;
}

function rmrf(p) {
  fs.rmSync(p, { recursive: true, force: true });
}

function copyTree(src, dest, rel = "") {
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    if (shouldExclude(rel || path.basename(src), true) && rel !== "") return;
    fs.mkdirSync(dest, { recursive: true });
    for (const name of fs.readdirSync(src)) {
      const childRel = rel ? `${rel}/${name}` : name;
      if (shouldExclude(childRel, fs.statSync(path.join(src, name)).isDirectory())) {
        continue;
      }
      copyTree(path.join(src, name), path.join(dest, name), childRel);
    }
    return;
  }
  if (shouldExclude(rel, false)) return;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

function listFiles(root, rel = "", out = []) {
  const abs = path.join(root, rel);
  const st = fs.statSync(abs);
  if (st.isDirectory()) {
    for (const name of fs.readdirSync(abs).sort()) {
      listFiles(root, rel ? `${rel}/${name}` : name, out);
    }
  } else {
    out.push(rel.replace(/\\/g, "/"));
  }
  return out;
}

function payloadHash(root) {
  const files = listFiles(root).filter((f) => f !== "CONTROL_CENTER_PAYLOAD_MANIFEST.json");
  const h = crypto.createHash("sha256");
  for (const f of files) {
    h.update(f);
    h.update("\0");
    h.update(fs.readFileSync(path.join(root, f)));
    h.update("\0");
  }
  return h.digest("hex");
}

function failClosed(message, extra = {}) {
  console.error(
    JSON.stringify(
      {
        ok: false,
        UNKNOWN_SOURCE_COMMIT_ALLOWED,
        error: message,
        ...extra,
      },
      null,
      2,
    ),
  );
  process.exit(1);
}

function main() {
  if (!fs.existsSync(path.join(CC_SRC, "server.js"))) {
    failClosed(`Control Center source missing: ${CC_SRC}/server.js`);
  }

  // Resolve source identity BEFORE packing a release candidate.
  const resolved = resolveSourceCommit({ repoRoot: REPO_ROOT });
  const identity = validatePackagedCommitIdentity(resolved.commit);
  const noGitMute = assertNoWindowsGlobalGitMutation([]);
  if (!resolved.ok || !identity.ok) {
    failClosed(
      "CONTROL_CENTER_SOURCE_COMMIT could not be established. Refusing to package.",
      {
        PACKAGED_CONTROL_CENTER_COMMIT_VALID: identity.PACKAGED_CONTROL_CENTER_COMMIT_VALID,
        PACKAGED_CONTROL_CENTER_COMMIT_UNKNOWN: identity.PACKAGED_CONTROL_CENTER_COMMIT_UNKNOWN,
        WINDOWS_GLOBAL_GIT_CONFIG_MUTATED: noGitMute.WINDOWS_GLOBAL_GIT_CONFIG_MUTATED,
        resolution: resolved,
      },
    );
  }
  if (!noGitMute.ok) {
    failClosed("Refusing to mutate Windows global Git config.", { noGitMute });
  }

  const commit = resolved.commit;

  const readmePath = path.join(OUT_DIR, "README.md");
  const readme =
    fs.existsSync(readmePath) ? fs.readFileSync(readmePath, "utf8") : null;

  rmrf(OUT_DIR);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  if (readme) fs.writeFileSync(readmePath, readme);

  for (const top of INCLUDE_TOP) {
    const src = path.join(CC_SRC, top);
    if (!fs.existsSync(src)) {
      if (top === "migrations") continue;
      failClosed(`Required Control Center path missing: ${top}`);
    }
    copyTree(src, path.join(OUT_DIR, top), top);
  }

  const files = listFiles(OUT_DIR);
  if (!files.includes("server.js")) failClosed("pack missing server.js");
  if (!files.some((f) => f.startsWith("lib/"))) failClosed("pack missing lib/");
  if (!files.some((f) => f.startsWith("public/"))) failClosed("pack missing public/");

  for (const f of files) {
    if (f === "data" || f.startsWith("data/") || f === ".env" || f.startsWith(".env.")) {
      failClosed(`Refusing to pack excluded path: ${f}`);
    }
  }

  const hash = payloadHash(OUT_DIR);
  const manifest = {
    schemaVersion: 1,
    DESKTOP_APP_VERSION: DESKTOP_PKG.version,
    CONTROL_CENTER_SOURCE_COMMIT: commit,
    CONTROL_CENTER_PAYLOAD_HASH: hash,
    PACKAGED_CONTROL_CENTER_PAYLOAD: "resources/control-center-payload",
    SOURCE_COMMIT_RESOLUTION_METHOD: resolved.method,
    packagedAt: new Date().toISOString(),
    fileCount: files.length,
    files,
    excludes: {
      dirs: [...EXCLUDE_DIR_NAMES],
      files: [...EXCLUDE_FILE_NAMES],
      suffixes: EXCLUDE_FILE_SUFFIXES,
    },
    GIT_CHECKOUT_REQUIRED_FOR_NORMAL_APP_USE: false,
    GIT_PULL_REQUIRED_FOR_NORMAL_APP_USE: false,
    POWERSHELL_REQUIRED_FOR_NORMAL_APP_USE: false,
    UNKNOWN_SOURCE_COMMIT_ALLOWED: false,
    WINDOWS_GLOBAL_GIT_CONFIG_MUTATED: false,
  };

  // Final fail-closed gate before writing manifest
  const finalIdentity = validatePackagedCommitIdentity(
    manifest.CONTROL_CENTER_SOURCE_COMMIT,
  );
  if (!finalIdentity.ok) {
    failClosed("Manifest would contain invalid source commit.", { finalIdentity });
  }

  fs.writeFileSync(
    path.join(OUT_DIR, "CONTROL_CENTER_PAYLOAD_MANIFEST.json"),
    JSON.stringify(manifest, null, 2) + "\n",
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        outDir: OUT_DIR,
        DESKTOP_APP_VERSION: manifest.DESKTOP_APP_VERSION,
        CONTROL_CENTER_SOURCE_COMMIT: commit,
        CONTROL_CENTER_PAYLOAD_HASH: hash,
        SOURCE_COMMIT_RESOLUTION_METHOD: resolved.method,
        PACKAGED_CONTROL_CENTER_COMMIT_VALID: "PASS",
        PACKAGED_CONTROL_CENTER_COMMIT_UNKNOWN: "NO",
        UNKNOWN_SOURCE_COMMIT_ALLOWED: false,
        WINDOWS_GLOBAL_GIT_CONFIG_MUTATED: false,
        fileCount: files.length,
      },
      null,
      2,
    ),
  );
}

main();
