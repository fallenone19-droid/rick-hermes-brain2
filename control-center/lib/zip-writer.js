/**
 * A minimal, dependency-free ZIP writer (DEFLATE via node:zlib, CRC32 hand-rolled) and a directory walker
 * that builds one from a job's repo. No external `zip` binary and no npm package — this box has neither
 * `zip` nor a zip library installed, and a handful of entries never need more than the ZIP spec itself.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** JS Date -> DOS date/time fields, the only timestamp format a ZIP local/central header holds. */
function dosDateTime(date) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const year = Math.max(1980, d.getFullYear());
  const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const dosDate = ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { dosTime, dosDate };
}

/**
 * Builds one ZIP file (as a Buffer) from `entries`: [{ path: "relative/forward/slash/name", data: Buffer, mtime? }].
 * Every entry is DEFLATEd; store-vs-deflate choice is not worth the complexity for job-sized output.
 */
export function createZip(entries) {
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.path.replace(/\\/g, "/"), "utf8");
    const data = entry.data;
    const { dosTime, dosDate } = dosDateTime(entry.mtime);
    const crc = crc32(data);
    const compressed = data.length ? zlib.deflateRawSync(data) : Buffer.alloc(0);
    const method = data.length ? 8 : 0; // 8 = deflate; an empty file is stored, deflating nothing is pointless
    const body = data.length ? compressed : data;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0, 6); // flags
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18); // compressed size
    local.writeUInt32LE(data.length, 22); // uncompressed size
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28); // extra field length
    localChunks.push(local, nameBuf, body);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4); // version made by
    central.writeUInt16LE(20, 6); // version needed
    central.writeUInt16LE(0, 8); // flags
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30); // extra field length
    central.writeUInt16LE(0, 32); // comment length
    central.writeUInt16LE(0, 34); // disk number start
    central.writeUInt16LE(0, 36); // internal attrs
    central.writeUInt32LE(0, 38); // external attrs
    central.writeUInt32LE(offset, 42); // relative offset of local header
    centralChunks.push(central, nameBuf);

    offset += local.length + nameBuf.length + body.length;
  }

  const centralStart = offset;
  const centralSize = centralChunks.reduce((n, b) => n + b.length, 0);

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4); // disk number
  end.writeUInt16LE(0, 6); // disk with central dir
  end.writeUInt16LE(entries.length, 8); // entries on this disk
  end.writeUInt16LE(entries.length, 10); // total entries
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(centralStart, 16);
  end.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([...localChunks, ...centralChunks, end]);
}

/** Directory names a build's repo never needs shipped back: version control, dependencies, build output. */
export const ZIP_SKIP_DIRS = new Set([".git", "node_modules", "bin", "obj", "dist", "build", ".next", "target", "__pycache__", ".venv"]);

/**
 * Walks `rootDir` (a job's repo), skipping ZIP_SKIP_DIRS at any depth, and returns createZip-ready entries.
 * Throws RICK_ZIP_TOO_BIG if the total would exceed `maxBytes` — the caller decides the fallback (e.g. no
 * file attached, just the text result) rather than silently truncating a download.
 */
export function collectZipEntries(rootDir, { maxBytes = 25 * 1024 * 1024, maxFiles = 2000 } = {}) {
  const entries = [];
  let total = 0;
  const walk = (dir, rel) => {
    let names;
    try {
      names = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return; // the folder may have been removed mid-walk; skip rather than crash a background job
    }
    for (const d of names) {
      if (d.isDirectory()) {
        // ZIP_SKIP_DIRS by name, plus every hidden directory (.git, .vs, .idea, ...) generically.
        if (ZIP_SKIP_DIRS.has(d.name) || d.name.startsWith(".")) continue;
        walk(path.join(dir, d.name), rel ? `${rel}/${d.name}` : d.name);
        continue;
      }
      if (!d.isFile()) continue;
      const full = path.join(dir, d.name);
      const data = fs.readFileSync(full);
      total += data.length;
      if (total > maxBytes) {
        const err = new Error("RICK_ZIP_TOO_BIG");
        err.code = "RICK_ZIP_TOO_BIG";
        throw err;
      }
      entries.push({ path: rel ? `${rel}/${d.name}` : d.name, data, mtime: fs.statSync(full).mtime });
      if (entries.length > maxFiles) {
        const err = new Error("RICK_ZIP_TOO_MANY_FILES");
        err.code = "RICK_ZIP_TOO_MANY_FILES";
        throw err;
      }
    }
  };
  walk(rootDir, "");
  return entries;
}
