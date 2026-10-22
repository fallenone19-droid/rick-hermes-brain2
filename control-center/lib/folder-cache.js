/**
 * One shared cache for the folders of small JSON files the Command Center reads on every page (gates, worker jobs, scheduler
 * events, inspections). Before this, several readers each re-read the whole gate folder (about 300 files) on every click, so a
 * page cost two to six full folder reads; on the Windows drive that was most of the page's time.
 *
 * Rules: a folder's listing and parsed files are kept for a short time (FOLDER_CACHE_MS, 10 s). Within that time only the
 * folder itself is looked at (its modified time and its entry count): a created, removed or renamed file changes one of
 * them and the cache is dropped. After that time every file's size and modified time are checked and only changed files are
 * read again; so a file rewritten in place by another process shows within 10 s (a created, removed or renamed file at once). A writer in this process calls
 * invalidateFolderCache(dir) after writing. Nothing here changes what a page shows, only how often the same files are read.
 */
// The default export (fs.readFileSync) rather than named imports, so a test can swap the read and count it.
import fs from "node:fs";
import path from "node:path";

export const FOLDER_CACHE_MS = Number(process.env.RICK_CC_FOLDER_CACHE_MS ?? 10_000);

/** dir -> { at, dirMtime, files: Map<name, { stamp, json }>, rows } */
const folders = new Map();

function dirMtime(dir) {
  try {
    return fs.statSync(dir).mtimeMs;
  } catch {
    return null;
  }
}

/** Every *.json file of a folder, parsed: [{ name, file, json }], unreadable files skipped. Order: the folder's listing. */
export function readJsonFolderCached(dir, opts = {}) {
  const ttl = typeof opts.ttlMs === "number" ? opts.ttlMs : FOLDER_CACHE_MS;
  const filter = opts.filter || ((name) => name.endsWith(".json"));
  const key = path.resolve(dir);
  const now = Date.now();
  const hit = folders.get(key);
  const mtime = dirMtime(dir);
  if (mtime === null) {
    folders.delete(key);
    return [];
  }
  let names = [];
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith(".json"));
  } catch {
    folders.delete(key);
    return [];
  }
  const dirStamp = `${mtime}:${names.length}`;
  if (hit && ttl > 0 && now - hit.at < ttl && hit.dirStamp === dirStamp) return hit.rows.filter((r) => filter(r.name));
  const files = new Map();
  const rows = [];
  for (const name of names) {
    const file = path.join(dir, name);
    let stamp = "";
    try {
      const st = fs.statSync(file);
      if (!st.isFile()) continue;
      stamp = `${st.mtimeMs}:${st.size}`;
    } catch {
      continue;
    }
    const old = hit?.files.get(name);
    let json;
    if (old && old.stamp === stamp) json = old.json;
    else {
      try {
        json = JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, ""));
      } catch {
        json = null;
      }
    }
    files.set(name, { stamp, json });
    if (json !== null && json !== undefined) rows.push({ name, file, json });
  }
  folders.set(key, { at: now, dirStamp, files, rows });
  return rows.filter((r) => filter(r.name));
}

/** The names of a folder's *.json files that could not be read as JSON (so a page can say so instead of hiding them). */
export function unreadableJsonFiles(dir, opts = {}) {
  readJsonFolderCached(dir, opts);
  const hit = folders.get(path.resolve(dir));
  if (!hit || !hit.files) return [];
  const filter = opts.filter || ((name) => name.endsWith(".json"));
  return [...hit.files.entries()].filter(([name, f]) => filter(name) && (f.json === null || f.json === undefined)).map(([name]) => name).sort();
}

/** Count and total size of a folder's *.json files, kept for ttlMs (default 60 s): the training set has hundreds of files. */
export function folderSizeCached(dir, ttlMs = 60_000) {
  const key = `size:${path.resolve(dir)}`;
  const now = Date.now();
  const hit = folders.get(key);
  const mtime = dirMtime(dir);
  if (mtime === null) {
    folders.delete(key);
    return { count: 0, bytes: 0 };
  }
  if (hit && now - hit.at < ttlMs && hit.dirMtime === mtime) return hit.value;
  let count = 0;
  let bytes = 0;
  try {
    for (const n of fs.readdirSync(dir)) {
      if (!n.endsWith(".json")) continue;
      try {
        bytes += fs.statSync(path.join(dir, n)).size;
        count += 1;
      } catch {
        /* skip */
      }
    }
  } catch {
    /* empty */
  }
  const value = { count, bytes };
  folders.set(key, { at: now, dirMtime: mtime, value });
  return value;
}

/** A big file parsed once per change (size and modified time), e.g. the inspector's usage log; parse(text) is yours. */
const bigFiles = new Map();
export function readFileParsedCached(file, parse) {
  const key = path.resolve(file);
  let stamp = "";
  try {
    const st = fs.statSync(file);
    stamp = `${st.mtimeMs}:${st.size}`;
  } catch {
    bigFiles.delete(key);
    return parse(null);
  }
  const hit = bigFiles.get(key);
  if (hit && hit.stamp === stamp) return hit.value;
  let text = null;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    text = null;
  }
  const value = parse(text);
  bigFiles.set(key, { stamp, value });
  return value;
}

/** Forget a folder (after this process wrote into it) or everything (tests). */
export function invalidateFolderCache(dir) {
  if (!dir) {
    folders.clear();
    bigFiles.clear();
    return;
  }
  const key = path.resolve(dir);
  folders.delete(key);
  folders.delete(`size:${key}`);
}
