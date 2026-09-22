/**
 * Persistent data preservation rules for desktop updates.
 * Mirrors runtime-payload preserve policy — updater must never delete these.
 */
"use strict";

const path = require("node:path");

/** Names never deleted/overwritten by updater install/rollback of app binaries. */
const PRESERVE_NAMES = new Set([
  "data",
  ".env",
  ".env.local",
  "logs",
  "CONTROL_CENTER_DEPLOYED_MANIFEST.json",
]);

const PRESERVE_SUFFIXES = [
  ".db",
  ".db-wal",
  ".db-shm",
  ".sqlite",
  ".sqlite3",
  ".log",
];

function shouldPreserveName(name) {
  const base = path.basename(String(name));
  if (PRESERVE_NAMES.has(base)) return true;
  const lower = base.toLowerCase();
  return PRESERVE_SUFFIXES.some((s) => lower.endsWith(s));
}

/**
 * Assert a planned delete/overwrite list does not touch preserved paths.
 * @returns {{ ok: true } | { ok: false, code: string, offenders: string[] }}
 */
function assertUpdateDoesNotTouchPersistentData(paths) {
  const offenders = [];
  for (const p of paths || []) {
    const parts = String(p).replace(/\\/g, "/").split("/");
    for (const part of parts) {
      if (shouldPreserveName(part)) {
        offenders.push(p);
        break;
      }
    }
  }
  if (offenders.length) {
    return {
      ok: false,
      code: "PERSISTENT_DATA_TOUCH_REFUSED",
      message: "Update plan would touch preserved persistent data",
      offenders,
    };
  }
  return { ok: true };
}

/**
 * Snapshot listing of preserved entries under a live root (for tests / rollback checks).
 */
function listPreservedEntries(liveRoot, fs = require("node:fs")) {
  if (!fs.existsSync(liveRoot)) return [];
  return fs
    .readdirSync(liveRoot)
    .filter((n) => shouldPreserveName(n))
    .sort();
}

module.exports = {
  PRESERVE_NAMES,
  PRESERVE_SUFFIXES,
  shouldPreserveName,
  assertUpdateDoesNotTouchPersistentData,
  listPreservedEntries,
};
