/**
 * Deterministic Windows packaging icon validation.
 * electron-builder NSIS requires icon ≥ 256×256 (PNG) or a multi-res ICO.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const MIN_EDGE = 256;

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 24) throw new Error(`PNG too short: ${filePath}`);
  if (buf.toString("hex", 0, 8) !== "89504e470d0a1a0a") {
    throw new Error(`Not a PNG: ${filePath}`);
  }
  // IHDR length(4)+type(4)+width(4)+height(4) starts at offset 8
  const type = buf.toString("ascii", 12, 16);
  if (type !== "IHDR") throw new Error(`Missing IHDR: ${filePath}`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

function readIcoMaxEdge(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 6) throw new Error(`ICO too short: ${filePath}`);
  const type = buf.readUInt16LE(2);
  if (type !== 1) throw new Error(`Not an ICO: ${filePath}`);
  const count = buf.readUInt16LE(4);
  if (count < 1) throw new Error(`ICO has no images: ${filePath}`);
  let maxEdge = 0;
  for (let i = 0; i < count; i++) {
    const off = 6 + i * 16;
    let w = buf[off];
    let h = buf[off + 1];
    // 0 means 256 in classic ICO; PNG-compressed entries may also store 0 for ≥256
    if (w === 0) w = 256;
    if (h === 0) h = 256;
    // Prefer actual PNG IHDR when the image payload is PNG
    const bytesInRes = buf.readUInt32LE(off + 8);
    const imgOff = buf.readUInt32LE(off + 12);
    if (imgOff + 24 <= buf.length && bytesInRes >= 24) {
      const sig = buf.toString("hex", imgOff, imgOff + 8);
      if (sig === "89504e470d0a1a0a") {
        const pw = buf.readUInt32BE(imgOff + 16);
        const ph = buf.readUInt32BE(imgOff + 20);
        w = pw;
        h = ph;
      }
    }
    maxEdge = Math.max(maxEdge, w, h);
  }
  return { count, maxEdge };
}

function resolveConfiguredIcon(packageJsonPath) {
  const pkg = JSON.parse(fs.readFileSync(packageJsonPath, "utf8"));
  const iconRel = pkg?.build?.win?.icon;
  if (!iconRel || typeof iconRel !== "string") {
    return { ok: false, reason: "MISSING_WIN_ICON_CONFIG", iconRel: null };
  }
  const desktopRoot = path.dirname(packageJsonPath);
  const iconPath = path.resolve(desktopRoot, iconRel);
  return { ok: true, iconRel, iconPath, pkg };
}

function validateWindowsPackagingIcon(opts = {}) {
  const packageJsonPath =
    opts.packageJsonPath ||
    path.join(__dirname, "..", "package.json");
  const configured = resolveConfiguredIcon(packageJsonPath);
  if (!configured.ok) {
    return {
      WINDOWS_ICON_SOURCE_VALID: false,
      WINDOWS_ICON_MINIMUM_SIZE: false,
      WINDOWS_PACKAGING_ICON_CONFIGURATION: false,
      OWNER_ICON_REQUIRED: true,
      detail: configured.reason,
    };
  }

  const { iconPath, iconRel } = configured;
  if (!fs.existsSync(iconPath)) {
    return {
      WINDOWS_ICON_SOURCE_VALID: false,
      WINDOWS_ICON_MINIMUM_SIZE: false,
      WINDOWS_PACKAGING_ICON_CONFIGURATION: false,
      OWNER_ICON_REQUIRED: true,
      iconRel,
      detail: "ICON_FILE_MISSING",
    };
  }

  const ext = path.extname(iconPath).toLowerCase();
  let width = 0;
  let height = 0;
  let maxEdge = 0;
  let kind = ext;

  if (ext === ".png") {
    const dim = readPngDimensions(iconPath);
    width = dim.width;
    height = dim.height;
    maxEdge = Math.max(width, height);
  } else if (ext === ".ico") {
    const ico = readIcoMaxEdge(iconPath);
    maxEdge = ico.maxEdge;
    width = maxEdge;
    height = maxEdge;
  } else {
    return {
      WINDOWS_ICON_SOURCE_VALID: false,
      WINDOWS_ICON_MINIMUM_SIZE: false,
      WINDOWS_PACKAGING_ICON_CONFIGURATION: false,
      OWNER_ICON_REQUIRED: true,
      iconRel,
      detail: `UNSUPPORTED_ICON_EXT:${ext}`,
    };
  }

  const minOk = maxEdge >= MIN_EDGE;
  return {
    WINDOWS_ICON_SOURCE_VALID: true,
    WINDOWS_ICON_MINIMUM_SIZE: minOk,
    WINDOWS_PACKAGING_ICON_CONFIGURATION: true,
    OWNER_ICON_REQUIRED: true,
    iconRel,
    iconPath,
    kind,
    width,
    height,
    maxEdge,
    MIN_EDGE,
  };
}

module.exports = {
  MIN_EDGE,
  readPngDimensions,
  readIcoMaxEdge,
  resolveConfiguredIcon,
  validateWindowsPackagingIcon,
};
