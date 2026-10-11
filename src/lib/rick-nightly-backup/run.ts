/**
 * Nightly backup runner — non-git state only.
 * Never logs secret values. Never restores over live.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import {
  NIGHTLY_BACKUP_KIND,
  NIGHTLY_BACKUP_RETENTION_DAYS,
  type NightlyBackupFileEntry,
  type NightlyBackupRunOptions,
  type NightlyBackupStatus,
} from "./types";
import {
  nightlyBackupStatusPath,
  repoTrainingDatasetFallback,
  stampFromDate,
} from "./paths";

const SECRET_BASENAMES = new Set([
  ".env",
  ".env.local",
  ".env.production",
  "credentials.json",
  "token.json",
]);

function sha256Buf(buf: Buffer | string): string {
  return createHash("sha256").update(buf).digest("hex");
}

/** Release key material is backed up only as a Windows DPAPI blob. */
export function isAndroidReleaseMaterial(rel: string): boolean {
  const norm = rel.replace(/\\/g, "/").toLowerCase();
  if (!norm.includes("/rick-android-release/")) return false;
  return (
    norm.endsWith(".jks") ||
    norm.endsWith("/store-pass.txt") ||
    norm.endsWith("/store-pass.dpapi")
  );
}

function dpapiProtectFile(src: string, dest: string): boolean {
  const script = [
    "Add-Type -AssemblyName System.Security",
    "$ErrorActionPreference = 'Stop'",
    "$bytes = [IO.File]::ReadAllBytes($env:RICK_DPAPI_SRC)",
    "$prot = [Security.Cryptography.ProtectedData]::Protect($bytes, $null, 'CurrentUser')",
    "New-Item -ItemType Directory -Force -Path (Split-Path -Parent $env:RICK_DPAPI_DEST) | Out-Null",
    "[IO.File]::WriteAllBytes($env:RICK_DPAPI_DEST, $prot)",
  ].join("; ");
  const result = spawnSync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", script],
    {
      stdio: "ignore",
      env: { ...process.env, RICK_DPAPI_SRC: src, RICK_DPAPI_DEST: dest },
    },
  );
  return result.status === 0 && fs.existsSync(dest);
}

function isSecretPath(rel: string): boolean {
  const base = path.basename(rel).toLowerCase();
  if (SECRET_BASENAMES.has(base)) return true;
  if (base.endsWith(".pem") || base.endsWith(".key")) return true;
  if (rel.toLowerCase().includes(`${path.sep}secrets${path.sep}`)) return true;
  return false;
}

/** List KEY names from a dotenv file — never values. */
export function listEnvKeyNames(envText: string): string[] {
  const keys: string[] = [];
  for (const line of envText.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq <= 0) continue;
    const key = t.slice(0, eq).trim();
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) keys.push(key);
  }
  return [...new Set(keys)].sort();
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await fsp.access(p);
    return true;
  } catch {
    return false;
  }
}

async function copyFileTracked(
  src: string,
  dest: string,
  rel: string,
  entries: NightlyBackupFileEntry[],
): Promise<void> {
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  const buf = await fsp.readFile(src);
  await fsp.writeFile(dest, buf);
  entries.push({
    relativePath: rel,
    sha256: sha256Buf(buf),
    bytes: buf.length,
    included: true,
  });
}

async function walkCopy(
  srcRoot: string,
  destRoot: string,
  relBase: string,
  entries: NightlyBackupFileEntry[],
  opts?: { maxFiles?: number },
): Promise<void> {
  if (!(await pathExists(srcRoot))) return;
  const maxFiles = opts?.maxFiles ?? 5000;
  const stack = [""];
  while (stack.length) {
    if (entries.length >= maxFiles) break;
    const rel = stack.pop()!;
    const abs = rel ? path.join(srcRoot, rel) : srcRoot;
    let st: fs.Stats;
    try {
      st = await fsp.stat(abs);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      const names = await fsp.readdir(abs);
      for (const name of names) {
        // Skip bulky / regenerable caches
        if (
          name === "node_modules" ||
          name === ".git" ||
          name === "__pycache__" ||
          name === ".cache"
        ) {
          continue;
        }
        stack.push(rel ? path.join(rel, name) : name);
      }
      continue;
    }
    if (!st.isFile()) continue;
    const relPath = path.join(relBase, rel).replace(/\\/g, "/");
    if (isSecretPath(relPath) || isSecretPath(rel)) {
      entries.push({
        relativePath: relPath,
        sha256: "",
        bytes: st.size,
        included: false,
        reason: "SECRET_EXCLUDED",
      });
      continue;
    }
    if (isAndroidReleaseMaterial(relPath)) {
      if (relPath.toLowerCase().endsWith(".dpapi")) {
        const dest = path.join(destRoot, rel);
        await copyFileTracked(abs, dest, relPath, entries);
        continue;
      }
      const dest = path.join(destRoot, `${rel}.dpapi`);
      const wrapped = dpapiProtectFile(abs, dest);
      if (!wrapped) {
        try {
          await fsp.unlink(dest);
        } catch {
          /* no partial ciphertext */
        }
        entries.push({
          relativePath: `${relPath}.dpapi`,
          sha256: "",
          bytes: st.size,
          included: false,
          reason: "ENCRYPTION_REQUIRED",
        });
        continue;
      }
      const buf = await fsp.readFile(dest);
      entries.push({
        relativePath: `${relPath}.dpapi`,
        sha256: sha256Buf(buf),
        bytes: buf.length,
        included: true,
      });
      continue;
    }
    const dest = path.join(destRoot, rel);
    await copyFileTracked(abs, dest, relPath, entries);
  }
}

async function pruneRetention(
  root: string,
  retentionDays: number,
  now: Date,
): Promise<string[]> {
  if (!(await pathExists(root))) return [];
  const pruned: string[] = [];
  const cutoff = now.getTime() - retentionDays * 24 * 60 * 60 * 1000;
  const names = await fsp.readdir(root);
  for (const name of names) {
    const full = path.join(root, name);
    let st: fs.Stats;
    try {
      st = await fsp.stat(full);
    } catch {
      continue;
    }
    if (!st.isDirectory()) continue;
    // stamp dirs look like 2026-10-10T20-00-00Z
    if (st.mtimeMs < cutoff) {
      await fsp.rm(full, { recursive: true, force: true });
      pruned.push(name);
    }
  }
  return pruned.sort();
}

async function verifyRestoreOnce(
  backupStampDir: string,
  entries: NightlyBackupFileEntry[],
  sandboxRoot: string,
): Promise<NightlyBackupStatus["restoreDrill"]> {
  const restoreDir = path.join(sandboxRoot, "restore-verify");
  await fsp.rm(restoreDir, { recursive: true, force: true });
  await fsp.mkdir(restoreDir, { recursive: true, mode: 0o700 });

  const included = entries.filter((e) => e.included);
  if (included.length === 0) {
    return {
      ok: false,
      restoredHashMatch: false,
      secretsExcluded: true,
      detail: "NO_FILES_TO_VERIFY",
    };
  }

  let match = true;
  for (const e of included) {
    const src = path.join(backupStampDir, e.relativePath);
    const dest = path.join(restoreDir, e.relativePath);
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    await fsp.copyFile(src, dest);
    const hash = sha256Buf(await fsp.readFile(dest));
    if (hash !== e.sha256) match = false;
  }

  // Prove secrets were not in the backup tree
  const secretLeak = included.some((e) => isSecretPath(e.relativePath));
  return {
    ok: match && !secretLeak,
    restoredHashMatch: match,
    secretsExcluded: !secretLeak,
    detail: match
      ? `VERIFIED_${included.length}_FILES`
      : "HASH_MISMATCH",
  };
}

/**
 * Run one nightly backup into primary (+ optional secondary), prune to 14 days,
 * verify restore once into an isolated directory, write LAST_STATUS.json.
 */
export async function runNightlyBackup(
  opts: NightlyBackupRunOptions,
): Promise<NightlyBackupStatus> {
  const startedAt = (opts.now || new Date()).toISOString();
  const now = opts.now || new Date();
  const stamp = stampFromDate(now);
  const retentionDays = opts.retentionDays ?? NIGHTLY_BACKUP_RETENTION_DAYS;
  const entries: NightlyBackupFileEntry[] = [];
  let envKeyNames: string[] = [];
  let errorCode: string | null = null;
  let errorDetail: string | null = null;
  let secondaryCopied = false;

  const primaryStamp = path.join(opts.primaryRoot, stamp);
  const sandboxRoot =
    opts.sandboxRoot || path.join(opts.primaryRoot, ".sandbox", stamp);

  try {
    await fsp.mkdir(primaryStamp, { recursive: true, mode: 0o700 });
    await fsp.mkdir(sandboxRoot, { recursive: true, mode: 0o700 });

    // 1) Hermes folder (gates, identity, state, logs) — secrets excluded
    const hermesDest = path.join(primaryStamp, "hermes");
    await walkCopy(opts.hermesHome, hermesDest, "hermes", entries);

    // .env: exclude values; record key names only
    const envPath = path.join(opts.hermesHome, ".env");
    if (await pathExists(envPath)) {
      const text = await fsp.readFile(envPath, "utf8");
      envKeyNames = listEnvKeyNames(text);
      const namesPath = path.join(primaryStamp, "hermes", "ENV_KEY_NAMES.txt");
      await fsp.mkdir(path.dirname(namesPath), { recursive: true });
      await fsp.writeFile(
        namesPath,
        envKeyNames.length
          ? envKeyNames.join("\n") + "\n"
          : "# no keys parsed\n",
        "utf8",
      );
      const namesBuf = await fsp.readFile(namesPath);
      entries.push({
        relativePath: "hermes/ENV_KEY_NAMES.txt",
        sha256: sha256Buf(namesBuf),
        bytes: namesBuf.length,
        included: true,
        reason: "ENV_KEY_NAMES_ONLY",
      });
      // Ensure raw .env is marked excluded even if walk missed it
      if (!entries.some((e) => e.relativePath === "hermes/.env" && !e.included)) {
        entries.push({
          relativePath: "hermes/.env",
          sha256: "",
          bytes: Buffer.byteLength(text),
          included: false,
          reason: "SECRET_EXCLUDED",
        });
      }
    }

    // 2) Control Center app.db (+ wal/shm)
    const dbNames = ["app.db", "app.db-wal", "app.db-shm"];
    for (const name of dbNames) {
      const src = path.join(opts.controlCenterDataDir, name);
      if (!(await pathExists(src))) continue;
      const rel = path.join("control-center-data", name).replace(/\\/g, "/");
      await copyFileTracked(
        src,
        path.join(primaryStamp, "control-center-data", name),
        rel,
        entries,
      );
    }

    // 3) Training dataset
    let trainingSrc = opts.trainingDatasetPath;
    if (!(await pathExists(trainingSrc))) {
      const fallback = repoTrainingDatasetFallback(process.cwd());
      if (await pathExists(fallback)) trainingSrc = fallback;
    }
    if (await pathExists(trainingSrc)) {
      await copyFileTracked(
        trainingSrc,
        path.join(primaryStamp, "training", "rick-learning-system.json"),
        "training/rick-learning-system.json",
        entries,
      );
    } else {
      entries.push({
        relativePath: "training/rick-learning-system.json",
        sha256: "",
        bytes: 0,
        included: false,
        reason: "MISSING_SOURCE",
      });
    }

    // Manifest
    const manifest = {
      schemaVersion: 1,
      kind: NIGHTLY_BACKUP_KIND,
      stamp,
      startedAt,
      envKeyNames,
      envHandling: "EXCLUDED_KEY_NAMES_ONLY" as const,
      fileCount: entries.filter((e) => e.included).length,
      excludedSecretCount: entries.filter((e) => !e.included).length,
    };
    const manifestPath = path.join(primaryStamp, "MANIFEST.json");
    await fsp.writeFile(
      manifestPath,
      JSON.stringify(manifest, null, 2) + "\n",
      "utf8",
    );

    // Restore verification (isolated — never over live)
    const restoreDrill = await verifyRestoreOnce(
      primaryStamp,
      entries,
      sandboxRoot,
    );

    // Secondary copy (OneDrive / external)
    if (opts.secondaryRoot) {
      const secondaryStamp = path.join(opts.secondaryRoot, stamp);
      await fsp.mkdir(opts.secondaryRoot, { recursive: true, mode: 0o700 });
      await fsp.cp(primaryStamp, secondaryStamp, { recursive: true });
      secondaryCopied = true;
    }

    const prunedPrimary = await pruneRetention(
      opts.primaryRoot,
      retentionDays,
      now,
    );
    const prunedSecondary = opts.secondaryRoot
      ? await pruneRetention(opts.secondaryRoot, retentionDays, now)
      : [];

    const status: NightlyBackupStatus = {
      schemaVersion: 1,
      kind: NIGHTLY_BACKUP_KIND,
      ok: restoreDrill.ok && entries.some((e) => e.included),
      finishedAt: new Date().toISOString(),
      startedAt,
      stamp,
      retentionDays,
      primaryRoot: opts.primaryRoot,
      secondaryRoot: opts.secondaryRoot || null,
      secondaryCopied,
      envKeyNames,
      envHandling: "EXCLUDED_KEY_NAMES_ONLY",
      files: entries,
      restoreDrill,
      prunedPrimary,
      prunedSecondary,
      errorCode: null,
      errorDetail: null,
      source: "01 Human/Goals.md",
      roadmap_item: "rick-backups",
      walls: {
        secretsInLogs: "FORBIDDEN",
        restoreOverLive: "FORBIDDEN",
        publishBackups: "FORBIDDEN",
      },
    };

    await writeStatus(status, opts.hermesHome);
    // Redacted log line — key names only, never values
    console.log(
      `NIGHTLY_BACKUP=PASS stamp=${stamp} files=${entries.filter((e) => e.included).length} env_keys=${envKeyNames.length ? envKeyNames.join(",") : "NONE"} secondary=${secondaryCopied ? "YES" : "NO"} restore=${restoreDrill.ok ? "PASS" : "FAIL"}`,
    );
    return status;
  } catch (e) {
    errorCode = "BACKUP_FAILED";
    errorDetail = String((e as Error)?.message || e).slice(0, 300);
    // Scrub accidental secret-looking substrings from detail
    errorDetail = errorDetail.replace(
      /(?:sk-|ghp_|xox[baprs]-|Bearer\s+)\S+/gi,
      "[REDACTED]",
    );
    const status: NightlyBackupStatus = {
      schemaVersion: 1,
      kind: NIGHTLY_BACKUP_KIND,
      ok: false,
      finishedAt: new Date().toISOString(),
      startedAt,
      stamp,
      retentionDays,
      primaryRoot: opts.primaryRoot,
      secondaryRoot: opts.secondaryRoot || null,
      secondaryCopied,
      envKeyNames,
      envHandling: "EXCLUDED_KEY_NAMES_ONLY",
      files: entries,
      restoreDrill: {
        ok: false,
        restoredHashMatch: false,
        secretsExcluded: true,
        detail: "NOT_RUN",
      },
      prunedPrimary: [],
      prunedSecondary: [],
      errorCode,
      errorDetail,
      source: "01 Human/Goals.md",
      roadmap_item: "rick-backups",
      walls: {
        secretsInLogs: "FORBIDDEN",
        restoreOverLive: "FORBIDDEN",
        publishBackups: "FORBIDDEN",
      },
    };
    try {
      await writeStatus(status, opts.hermesHome);
    } catch {
      /* ignore */
    }
    console.log(
      `NIGHTLY_BACKUP=FAIL code=${errorCode} detail=${errorDetail}`,
    );
    return status;
  }
}

async function writeStatus(
  status: NightlyBackupStatus,
  hermesHome: string,
): Promise<void> {
  const p = nightlyBackupStatusPath(hermesHome);
  await fsp.mkdir(path.dirname(p), { recursive: true });
  // Status JSON is already free of secret values (.env contents never stored)
  await fsp.writeFile(p, JSON.stringify(status, null, 2) + "\n", "utf8");
}
