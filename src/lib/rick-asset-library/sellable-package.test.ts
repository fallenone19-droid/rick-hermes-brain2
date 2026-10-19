/**
 * Michael's rule of 2026-10-19: Rick Studio and FFmpeg are banned from any packaged copy of Rick that could be sold or hosted. The check must FAIL on any file, folder or dependency of either.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { checkSellablePackage, sellableViolationForDependency, sellableViolationForPath } from "./sellable-package";

const script = path.join(process.cwd(), "scripts", "rick-license-check-package.mts");
const run = (folder?: string) => spawnSync(process.execPath, [path.join(process.cwd(), "node_modules", ".bin", "tsx"), script, ...(folder ? [folder] : [])], { encoding: "utf8", timeout: 60_000 });

function pack(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sellable-"));
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  return dir;
}

test("paths: any Rick Studio or FFmpeg file, folder, binary or library name is a violation; ordinary Rick files are not", () => {
  for (const bad of ["rick-studio/app.js", "services/rick_studio/x.py", "vendor/Rick Studio/readme.md", "bin/ffmpeg", "bin/ffmpeg.exe", "tools/ffprobe", "lib/libavcodec.so.60", "lib/avformat-60.dll", "node_modules/ffmpeg-static/index.js", "wasm/ffmpeg-core.wasm", "node_modules/@ffmpeg/core/package.json", "control-center/lib/studio.js", "control-center/lib/studio-page.js", "control-center/test/studio.test.js", "public/studio/index.html"]) {
    assert.notEqual(sellableViolationForPath(bad), null, bad);
  }
  assert.equal(sellableViolationForPath("rick-studio/app.js"), "rick-studio");
  assert.equal(sellableViolationForPath("bin/ffmpeg"), "ffmpeg");
  for (const ok of ["src/lib/rick-loop-doctor/decide.ts", "control-center/lib/nav.js", "README.md", "node_modules/zod/package.json", "rick/toolkit/video.md", "control-center/lib/nav.js", "docs/bluestudiolike.md", "scripts/restudio.mjs"]) {
    assert.equal(sellableViolationForPath(ok), null, ok);
  }
});

test("dependencies: the common FFmpeg wrappers and a Rick Studio package are violations; ordinary ones are not", () => {
  for (const bad of ["fluent-ffmpeg", "ffmpeg-static", "ffprobe-static", "@ffmpeg/ffmpeg", "@ffmpeg-installer/ffmpeg", "ffmpeg-python", "imageio-ffmpeg", "rick-studio", "@rick/studio", "ffmpeg>=6"]) {
    assert.notEqual(sellableViolationForDependency(bad), null, bad);
  }
  for (const ok of ["react", "zod", "next", "requests>=2", "pillow==10.0"]) assert.equal(sellableViolationForDependency(ok), null, ok);
});

test("checkSellablePackage reports every hit with the reason; a clean package has none", () => {
  const hits = checkSellablePackage({ files: ["src/a.ts", "rick-studio/x.js", "bin/ffmpeg"], dependencies: [{ from: "package.json", name: "fluent-ffmpeg" }, { from: "package.json", name: "zod" }] });
  assert.equal(hits.length, 3);
  assert.deepEqual(hits.map((h) => h.rule).sort(), ["ffmpeg", "ffmpeg", "rick-studio"]);
  assert.match(hits[0]!.why, /Michael, 2026-10-19/);
  assert.deepEqual(checkSellablePackage({ files: ["src/a.ts", "README.md"], dependencies: [{ from: "package.json", name: "zod" }] }), []);
});

test("the real script on a real folder: a clean copy passes (exit 0); a planted Rick Studio file, FFmpeg binary or dependency fails (exit 1) and says which", () => {
  const clean = pack({ "package.json": JSON.stringify({ dependencies: { zod: "^3" } }), "src/index.ts": "export {};\n", "LICENSE": "MIT\n" });
  const studio = pack({ "package.json": "{}", "rick-studio/editor.js": "x" });
  const binary = pack({ "package.json": "{}", "bin/ffmpeg": "x" });
  const dep = pack({ "package.json": JSON.stringify({ dependencies: { "fluent-ffmpeg": "^2" } }) });
  const py = pack({ "requirements.txt": "requests\nimageio-ffmpeg==0.4\n" });
  const broken = pack({ "package.json": "{not json" });
  try {
    const ok = run(clean);
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    assert.match(ok.stdout, /SELLABLE_LICENSE_CHECK=PASS/);
    for (const [folder, what] of [[studio, "rick-studio"], [binary, "ffmpeg"], [dep, "ffmpeg"], [py, "ffmpeg"]] as const) {
      const r = run(folder);
      assert.equal(r.status, 1, `${what}: ${r.stdout}`);
      assert.match(r.stdout, /SELLABLE_LICENSE_CHECK=FAIL/);
      assert.match(r.stdout, new RegExp(`VIOLATION ${what}`));
    }
    const unreadable = run(broken);
    assert.equal(unreadable.status, 1);
    assert.match(unreadable.stdout, /UNREADABLE package\.json/);
    const missing = run(path.join(os.tmpdir(), "does-not-exist-sellable"));
    assert.equal(missing.status, 1);
    assert.match(missing.stdout, /SELLABLE_LICENSE_CHECK=FAIL cannot read/);
    assert.equal(run().status, 1, "no folder given fails");
  } finally {
    for (const d of [clean, studio, binary, dep, py, broken]) fs.rmSync(d, { recursive: true, force: true });
  }
});
