import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  BAK_KEEP_DEFAULT,
  planStampedBakDeletes,
  pruneStampedBakRoots,
  pruneStampedBaksBeside,
  stampSortKey,
} from "../../scripts/rick-bak-cleanup.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

function write(file, body) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
}

test("newer stamps sort after older stamps across the three stamp shapes", () => {
  const oldest = stampSortKey("20261001000000");
  const mid = stampSortKey("2026-10-05T00-00-00-000Z");
  const compact = stampSortKey("2026-10-11T153000000Z");
  assert.ok(oldest < mid);
  assert.ok(mid < compact);
  assert.equal(BAK_KEEP_DEFAULT, 2);
});

test("plan keeps the newest two per live file and leaves other files alone", () => {
  const files = [
    { dir: "/h", stem: "SOUL.md", name: "a", absPath: "/h/a", bytes: 1, key: "20261001000000000" },
    { dir: "/h", stem: "SOUL.md", name: "b", absPath: "/h/b", bytes: 1, key: "20261005000000000" },
    { dir: "/h", stem: "SOUL.md", name: "c", absPath: "/h/c", bytes: 1, key: "20261010000000000" },
    { dir: "/h", stem: "SOUL.md", name: "d", absPath: "/h/d", bytes: 1, key: "20261011000000000" },
    { dir: "/other", stem: "SOUL.md", name: "e", absPath: "/other/e", bytes: 4, key: "20260101000000000" },
  ];
  const plan = planStampedBakDeletes(files, 2);
  assert.deepEqual(
    plan.kept.map((file) => file.name).sort(),
    ["c", "d", "e"],
  );
  assert.deepEqual(
    plan.drop.map((file) => file.name).sort(),
    ["a", "b"],
  );
});

test("a root prune deletes old stamped backups and keeps live files", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rick-bak-"));
  const secret = "sk-test-secret-value";
  write(path.join(root, "SOUL.md"), "live-soul");
  write(path.join(root, "SOUL.md.bak.20261001000000"), "old-1");
  write(path.join(root, "SOUL.md.bak.20261005000000"), "old-2");
  write(path.join(root, "SOUL.md.bak.2026-10-10T00-00-00-000Z"), "keep-older");
  write(path.join(root, "SOUL.md.bak.2026-10-11T153000000Z"), "keep-newest");
  write(path.join(root, "notes.txt.bak"), "unstamped");
  write(path.join(root, "readme.bak.not-a-stamp"), "notes");
  write(path.join(root, ".env"), secret);
  write(path.join(root, ".env.bak.20260101000000"), secret);
  write(path.join(root, ".env.bak.20261011120000"), "env-mid");
  write(path.join(root, ".env.bak.20261011130000"), "env-new");
  write(path.join(root, "node_modules", "pkg", "index.js.bak.20200101000000"), "dep");
  write(path.join(root, "backups", "nightly", "x.bak.20200101000000"), "snapshot");
  write(path.join(root, "rick-nightly-backup", "y.bak.20200101000000"), "snapshot");
  write(path.join(root, "sub", "server.js"), "live-server");
  write(path.join(root, "sub", "server.js.bak.20261001010101"), "s-old");
  write(path.join(root, "sub", "server.js.bak.20261002010101"), "s-mid");
  write(path.join(root, "sub", "server.js.bak.20261003010101"), "s-new");

  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "rick-bak-out-"));
  write(path.join(outside, "secret.txt"), secret);
  const link = path.join(root, "SOUL.md.bak.20200101000000");
  fs.symlinkSync(path.join(outside, "secret.txt"), link);

  const dry = pruneStampedBakRoots([root], { keep: 2, dryRun: true });
  assert.ok(dry.removed >= 4);
  assert.equal(fs.existsSync(path.join(root, "SOUL.md.bak.20261001000000")), true);

  const result = pruneStampedBakRoots([root], { keep: 2 });
  assert.equal(fs.readFileSync(path.join(root, "SOUL.md"), "utf8"), "live-soul");
  assert.equal(fs.readFileSync(path.join(root, ".env"), "utf8"), secret);
  assert.equal(fs.existsSync(path.join(root, "SOUL.md.bak.20261001000000")), false);
  assert.equal(fs.existsSync(path.join(root, "SOUL.md.bak.20261005000000")), false);
  assert.equal(fs.existsSync(path.join(root, "SOUL.md.bak.2026-10-10T00-00-00-000Z")), true);
  assert.equal(fs.existsSync(path.join(root, "SOUL.md.bak.2026-10-11T153000000Z")), true);
  assert.equal(fs.readFileSync(path.join(root, "notes.txt.bak"), "utf8"), "unstamped");
  assert.equal(fs.readFileSync(path.join(root, "readme.bak.not-a-stamp"), "utf8"), "notes");
  assert.equal(fs.existsSync(path.join(root, ".env.bak.20260101000000")), false);
  assert.equal(fs.existsSync(path.join(root, ".env.bak.20261011120000")), true);
  assert.equal(fs.existsSync(path.join(root, ".env.bak.20261011130000")), true);
  assert.equal(
    fs.existsSync(path.join(root, "node_modules", "pkg", "index.js.bak.20200101000000")),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(root, "backups", "nightly", "x.bak.20200101000000")),
    true,
  );
  assert.equal(
    fs.existsSync(path.join(root, "rick-nightly-backup", "y.bak.20200101000000")),
    true,
  );
  assert.equal(fs.existsSync(path.join(root, "sub", "server.js.bak.20261001010101")), false);
  assert.equal(fs.existsSync(path.join(root, "sub", "server.js.bak.20261002010101")), true);
  assert.equal(fs.existsSync(path.join(root, "sub", "server.js.bak.20261003010101")), true);
  assert.equal(fs.existsSync(link), true);
  assert.equal(fs.readFileSync(path.join(outside, "secret.txt"), "utf8"), secret);
  assert.equal(JSON.stringify(result).includes(secret), false);
  assert.ok(result.removed >= 4);
  assert.ok(result.bytes > 0);

  fs.rmSync(root, { recursive: true, force: true });
  fs.rmSync(outside, { recursive: true, force: true });
});

test("beside-file trim protects the backup just written", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rick-bak-beside-"));
  const live = path.join(root, "DISCORD_RICK_IDENTITY.json");
  write(live, "live");
  const oldest = path.join(live + ".bak.20261001000000");
  const mid = path.join(live + ".bak.20261002000000");
  const newest = path.join(live + ".bak.20261003000000");
  write(oldest, "old");
  write(mid, "mid");
  write(newest, "new");
  const result = pruneStampedBaksBeside(live, { keep: 1, protect: oldest });
  assert.equal(fs.existsSync(oldest), true);
  assert.equal(fs.existsSync(mid), false);
  assert.equal(fs.existsSync(newest), true);
  assert.equal(fs.readFileSync(live, "utf8"), "live");
  assert.equal(result.removed, 1);
  fs.rmSync(root, { recursive: true, force: true });
});

test("the cli reports counts and does not print file contents", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rick-bak-cli-"));
  const secret = "sk-test-secret-value";
  write(path.join(root, "SOUL.md"), secret);
  write(path.join(root, "SOUL.md.bak.20261001000000"), secret);
  write(path.join(root, "SOUL.md.bak.20261002000000"), "two");
  write(path.join(root, "SOUL.md.bak.20261003000000"), "three");
  const tool = path.join(repoRoot, "scripts", "rick-bak-cleanup.mjs");
  const run = spawnSync(
    process.execPath,
    [tool, "--root", root, "--keep", "2"],
    { encoding: "utf8" },
  );
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /BAK_CLEANUP removed=1 kept=2 bytes=\d+/);
  assert.match(run.stdout, /BAK_KEEP=2/);
  assert.equal(run.stdout.includes(secret), false);
  assert.equal(fs.existsSync(path.join(root, "SOUL.md.bak.20261001000000")), false);
  assert.equal(fs.readFileSync(path.join(root, "SOUL.md"), "utf8"), secret);
  fs.rmSync(root, { recursive: true, force: true });
});

test("sync ships the trimmer and identity writes call it", () => {
  const ps1 = fs.readFileSync(path.join(repoRoot, "scripts", "rick-bak-cleanup.ps1"), "utf8");
  assert.equal([...ps1].every((ch) => ch.charCodeAt(0) <= 127), true);
  assert.match(ps1, /#Requires -Version 5\.1/);
  assert.match(ps1, /rick-bak-cleanup\.mjs/);
  assert.equal(ps1.includes("&&"), false);
  assert.equal(ps1.includes("||"), false);
  const sync = fs.readFileSync(path.join(repoRoot, "scripts", "sync-hermes.ps1"), "utf8");
  const canon = fs.readFileSync(path.join(repoRoot, "scripts", "rick-canonical-sync.ps1"), "utf8");
  assert.match(sync, /BAK_CLEANUP_RAN=YES/);
  assert.match(sync, /rick-bak-cleanup\.ps1/);
  assert.match(sync, /rick-bak-cleanup\.mjs/);
  assert.match(canon, /scripts\/rick-bak-cleanup\.ps1/);
  assert.match(canon, /scripts\/rick-bak-cleanup\.mjs/);
  const identity = fs.readFileSync(
    path.join(repoRoot, "src", "lib", "rick-canonical-repo-runtime", "discord-version-verify.ts"),
    "utf8",
  );
  const activate = fs.readFileSync(
    path.join(repoRoot, "src", "lib", "rick-canonical-repo-runtime", "discord-live-activate.ts"),
    "utf8",
  );
  assert.match(identity, /pruneStampedBaksBeside\(identityPath, \{ keep: 2, protect: backupPath \}\)/);
  assert.match(activate, /pruneStampedBaksBeside\(filePath, \{ keep: 2, protect: bak \}\)/);
});
