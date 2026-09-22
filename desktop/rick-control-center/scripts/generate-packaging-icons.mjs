#!/usr/bin/env node
/**
 * Generate Windows packaging icons from the canonical Rick SVG geometry.
 * Source identity: control-center/public/icons/icon.svg (same mark as
 * desktop/rick-control-center/resources/icons/icon.svg).
 *
 * OWNER_ICON_REQUIRED = YES — this is a temporary packaging-valid raster,
 * not final owner artwork.
 *
 * No redesign: same dark rounded square (#0b1220) + cyan ring/dot (#7dd3fc).
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT_DIR = path.join(ROOT, "resources", "icons");
const PNG_SIZE = 512;
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];

const BG = { r: 0x0b, g: 0x12, b: 0x20, a: 255 };
const CYAN = { r: 0x7d, g: 0xd3, b: 0xfc, a: 255 };

function clamp01(x) {
  return Math.max(0, Math.min(1, x));
}

/** Smooth coverage for a circle edge (anti-aliased). */
function circleCoverage(px, py, cx, cy, r) {
  const d = Math.hypot(px - cx, py - cy);
  const aa = 0.65;
  return clamp01((r + aa - d) / (2 * aa));
}

/** Coverage for a ring (stroke) of given half-width. */
function ringCoverage(px, py, cx, cy, r, halfWidth) {
  const d = Math.hypot(px - cx, py - cy);
  const aa = 0.65;
  const inner = r - halfWidth;
  const outer = r + halfWidth;
  const outerC = clamp01((outer + aa - d) / (2 * aa));
  const innerC = clamp01((d - (inner - aa)) / (2 * aa));
  return Math.min(outerC, innerC);
}

/** Rounded-rect coverage in viewBox units (0..64). */
function roundedRectCoverage(px, py, size, radius) {
  const aa = 0.65;
  // Distance outside the rounded rect (positive = outside).
  const x = px;
  const y = py;
  const w = size;
  const h = size;
  const r = radius;
  let dx = 0;
  let dy = 0;
  if (x < r) dx = r - x;
  else if (x > w - r) dx = x - (w - r);
  if (y < r) dy = r - y;
  else if (y > h - r) dy = y - (h - r);

  let dist;
  if (dx === 0 && dy === 0) {
    // Inside the inner rect (or on flat edge interior).
    const dEdge = Math.min(x, y, w - x, h - y);
    dist = -dEdge;
  } else if (dx === 0) {
    dist = dy - r;
  } else if (dy === 0) {
    dist = dx - r;
  } else {
    dist = Math.hypot(dx, dy) - r;
  }
  return clamp01((aa - dist) / (2 * aa));
}

function blend(dst, src, a) {
  if (a <= 0) return dst;
  if (a >= 1) return { ...src };
  const ia = 1 - a;
  return {
    r: Math.round(src.r * a + dst.r * ia),
    g: Math.round(src.g * a + dst.g * ia),
    b: Math.round(src.b * a + dst.b * ia),
    a: Math.round(src.a * a + dst.a * ia),
  };
}

/**
 * Rasterize the canonical 64×64 Rick mark into an RGBA buffer of `size`².
 */
function rasterize(size) {
  const scale = size / 64;
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Sample at pixel center in viewBox coords.
      const vx = (x + 0.5) / scale;
      const vy = (y + 0.5) / scale;
      let c = { r: 0, g: 0, b: 0, a: 0 };

      const bgA = roundedRectCoverage(vx, vy, 64, 14);
      c = blend(c, BG, bgA);

      const ringA = ringCoverage(vx, vy, 32, 32, 14, 2); // stroke-width 4 → half 2
      c = blend(c, CYAN, ringA * bgA);

      const dotA = circleCoverage(vx, vy, 32, 32, 5);
      c = blend(c, CYAN, dotA * bgA);

      const i = (y * size + x) * 4;
      buf[i] = c.r;
      buf[i + 1] = c.g;
      buf[i + 2] = c.b;
      buf[i + 3] = c.a;
    }
  }
  return buf;
}

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? (0xedb88320 ^ (c >>> 1)) : c >>> 1;
    }
  }
  return ~c >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcBuf), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(rgba, size) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/** ICO with embedded PNG images (Vista+), one entry per size. */
function encodeIco(pngBySize) {
  const sizes = Object.keys(pngBySize)
    .map(Number)
    .sort((a, b) => a - b);
  const count = sizes.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // image type ICO
  header.writeUInt16LE(count, 4);

  const entries = [];
  const images = [];
  let offset = 6 + count * 16;
  for (const size of sizes) {
    const png = pngBySize[size];
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bit count
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    images.push(png);
    offset += png.length;
  }
  return Buffer.concat([header, ...entries, ...images]);
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const png512Rgba = rasterize(PNG_SIZE);
  const png512 = encodePng(png512Rgba, PNG_SIZE);
  const pngPath = path.join(OUT_DIR, "icon.png");
  fs.writeFileSync(pngPath, png512);

  const pngBySize = {};
  for (const s of ICO_SIZES) {
    pngBySize[s] = encodePng(rasterize(s), s);
  }
  // Also include 512 in ICO for high-DPI.
  pngBySize[512] = png512;
  const ico = encodeIco(pngBySize);
  const icoPath = path.join(OUT_DIR, "icon.ico");
  fs.writeFileSync(icoPath, ico);

  // Sanity: PNG IHDR dimensions
  const w = png512.readUInt32BE(16);
  const h = png512.readUInt32BE(20);
  if (w < 256 || h < 256) {
    throw new Error(`generated PNG too small: ${w}x${h}`);
  }

  console.log(
    JSON.stringify(
      {
        png: pngPath,
        pngBytes: png512.length,
        pngDimensions: `${w}x${h}`,
        ico: icoPath,
        icoBytes: ico.length,
        icoSizes: Object.keys(pngBySize)
          .map(Number)
          .sort((a, b) => a - b),
        source: "control-center/public/icons/icon.svg geometry (canonical Rick mark)",
        OWNER_ICON_REQUIRED: true,
      },
      null,
      2,
    ),
  );
}

main();
