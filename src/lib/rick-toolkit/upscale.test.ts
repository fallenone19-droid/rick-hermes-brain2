import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import zlib from "node:zlib";
import { interpolateFrame, loadToolkitConfig, upscaleImage } from "./index";

const repoRoot = process.cwd();

function crc32(buf: Buffer): number {
  let c, crc = ~0;
  for (const byte of buf) {
    c = (crc ^ byte) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return ~crc >>> 0;
}
const chunk = (t: string, d: Buffer) => {
  const body = Buffer.concat([Buffer.from(t), d]);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(d.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
/** 64x64 RGB PNG: dark background, a yellow 16x16 square centred at (cx, 32). */
function squarePng(cx: number): Buffer {
  const w = 64;
  const rows: Buffer[] = [];
  for (let y = 0; y < w; y++) {
    const row = Buffer.alloc(1 + w * 3);
    for (let x = 0; x < w; x++) {
      const on = Math.abs(x - cx) < 8 && Math.abs(y - 32) < 8;
      row.set(on ? [255, 200, 0] : [20, 20, 60], 1 + x * 3);
    }
    rows.push(row);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(w, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(Buffer.concat(rows))), chunk("IEND", Buffer.alloc(0))]);
}
/** Mean x of the yellow pixels in an 8-bit RGB/RGBA PNG (handles all five PNG row filters). */
function yellowCentroidX(png: Buffer): number {
  let i = 8, idat = Buffer.alloc(0), w = 0, h = 0, ct = 2;
  while (i < png.length) {
    const n = png.readUInt32BE(i);
    const t = png.toString("latin1", i + 4, i + 8);
    const d = png.subarray(i + 8, i + 8 + n);
    if (t === "IHDR") { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ct = d[9]; }
    if (t === "IDAT") idat = Buffer.concat([idat, d]);
    i += 12 + n;
  }
  const bpp = ct === 6 ? 4 : 3, s = w * bpp, raw = zlib.inflateSync(idat);
  let prev = Buffer.alloc(s), sum = 0, count = 0;
  for (let y = 0; y < h; y++) {
    const f = raw[y * (s + 1)], row = Buffer.from(raw.subarray(y * (s + 1) + 1, (y + 1) * (s + 1)));
    for (let x = 0; x < s; x++) {
      const a = x >= bpp ? row[x - bpp] : 0, u = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
      let add = 0;
      if (f === 1) add = a; else if (f === 2) add = u; else if (f === 3) add = (a + u) >> 1;
      else if (f === 4) { const p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c); add = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
      row[x] = (row[x] + add) & 255;
    }
    for (let x = 0; x < w; x++) if (row[x * bpp] > 150 && row[x * bpp + 1] > 120 && row[x * bpp + 2] < 100) { sum += x; count++; }
    prev = row;
  }
  return sum / count;
}

test("squarePng / yellowCentroidX helpers agree", () => {
  assert.equal(yellowCentroidX(squarePng(16)), 16);
  assert.equal(yellowCentroidX(squarePng(40)), 40);
});

test("mock interpolation copies a frame; bad paths are refused", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-up-"));
  try {
    fs.writeFileSync(path.join(dir, "a.png"), squarePng(16));
    fs.writeFileSync(path.join(dir, "b.png"), squarePng(40));
    const r = interpolateFrame(path.join(dir, "a.png"), path.join(dir, "b.png"), path.join(dir, "m.png"), { repoRoot, mock: true });
    assert.equal(r.mock, true);
    assert.ok(fs.existsSync(path.join(dir, "m.png")));
    assert.throws(() => interpolateFrame("a.exe", "b.png", "c.png", { repoRoot, mock: true }), /bad_image_path/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Real-ESRGAN and Real-CUGAN are not used (weights have no license statement); waifu2x is the sharpen engine", () => {
  const engines = loadToolkitConfig(repoRoot).capabilities["rick-upscale"]!.engines;
  assert.match(engines.realesrgan.unavailable ?? "", /weights/);
  assert.match(engines.realcugan.unavailable ?? "", /Real-CUGAN/);
  assert.equal(engines.waifu2x.license, "MIT");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-up-"));
  try {
    fs.writeFileSync(path.join(dir, "a.png"), squarePng(16));
    const m = upscaleImage(path.join(dir, "a.png"), path.join(dir, "o.png"), { repoRoot, mock: true });
    assert.equal(m.mock, true);
    assert.equal(m.engine, "waifu2x");
    assert.throws(() => upscaleImage("a.exe", "b.png", { repoRoot, mock: true }), /bad_image_path/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const w2x = loadToolkitConfig(repoRoot).capabilities["rick-upscale"]!.engines.waifu2x.installedAt!;
test("real waifu2x on the AMD GPU: a 64x64 image comes back 128x128", { skip: !fs.existsSync(w2x), timeout: 300_000 }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-up-"));
  try {
    fs.writeFileSync(path.join(dir, "a.png"), squarePng(30));
    const r = upscaleImage(path.join(dir, "a.png"), path.join(dir, "big.png"), { repoRoot });
    assert.equal(r.mock, false);
    assert.match(r.gpu, /AMD|Radeon|NVIDIA|Intel/i);
    const png = fs.readFileSync(path.join(dir, "big.png"));
    assert.equal(png.readUInt32BE(16), 128);
    assert.equal(png.readUInt32BE(20), 128);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const exe = loadToolkitConfig(repoRoot).capabilities["rick-upscale"]!.engines.rife.installedAt!;
test("real RIFE on the AMD GPU: the middle frame sits halfway between the two squares", { skip: !fs.existsSync(exe), timeout: 300_000 }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-up-"));
  try {
    fs.writeFileSync(path.join(dir, "a.png"), squarePng(16));
    fs.writeFileSync(path.join(dir, "b.png"), squarePng(40));
    const r = interpolateFrame(path.join(dir, "a.png"), path.join(dir, "b.png"), path.join(dir, "mid.png"), { repoRoot });
    assert.equal(r.mock, false);
    assert.match(r.gpu, /AMD|Radeon|NVIDIA|Intel/i);
    const x = yellowCentroidX(fs.readFileSync(path.join(dir, "mid.png")));
    assert.ok(Math.abs(x - 28) <= 2, `centroid ${x}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
