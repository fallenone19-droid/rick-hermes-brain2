/**
 * Encrypted off-site backup from the latest nightly stamp.
 * Ships switched OFF unless RICK_OFFSITE_BACKUP_ENABLED=1.
 */
import { createHash } from "node:crypto";
import fsp from "node:fs/promises";
import path from "node:path";
import {
  decryptCiphertext,
  encryptPlaintext,
  parseArchive,
  serializeArchive,
} from "./crypto";
import {
  assertOffsiteDestinationAllowed,
  isOffsiteBackupEnabled,
  offsiteBackupStatusPath,
} from "./paths";
import { runOffsiteRestoreDrill } from "./restore-drill";
import { resolveNightlyStampDir } from "./stamps";
import { createTarGz } from "./tar";
import {
  OFFSITE_BACKUP_KIND,
  OFFSITE_BACKUP_RETENTION_DAYS,
  OFFSITE_FILE_EXT,
  type OffsiteBackupRunOptions,
  type OffsiteBackupStatus,
} from "./types";

function sha256(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

function scrubDetail(msg: string): string {
  return msg
    .replace(/(?:sk-|ghp_|xox[baprs]-|Bearer\s+)\S+/gi, "[REDACTED]")
    .slice(0, 300);
}

async function pruneArchives(
  offsiteRoot: string,
  retentionDays: number,
  now: Date,
): Promise<string[]> {
  const pruned: string[] = [];
  let names: string[] = [];
  try {
    names = await fsp.readdir(offsiteRoot);
  } catch {
    return pruned;
  }
  const cutoff = now.getTime() - retentionDays * 24 * 60 * 60 * 1000;
  for (const name of names) {
    if (!name.endsWith(OFFSITE_FILE_EXT)) continue;
    const full = path.join(offsiteRoot, name);
    try {
      const st = await fsp.stat(full);
      if (st.mtimeMs < cutoff) {
        await fsp.rm(full, { force: true });
        pruned.push(name);
      }
    } catch {
      continue;
    }
  }
  return pruned.sort();
}

async function writeStatus(
  status: OffsiteBackupStatus,
  hermesHome: string,
): Promise<void> {
  try {
    const p = offsiteBackupStatusPath(hermesHome);
    await fsp.mkdir(path.dirname(p), { recursive: true });
    await fsp.writeFile(p, JSON.stringify(status, null, 2) + "\n", "utf8");
  } catch {
    /* Hermes home may be unavailable on CI/cloud — status is optional there */
  }
}

export async function runOffsiteBackup(
  opts: OffsiteBackupRunOptions,
): Promise<OffsiteBackupStatus> {
  const startedAt = (opts.now || new Date()).toISOString();
  const now = opts.now || new Date();
  const enabled = opts.forceRun || isOffsiteBackupEnabled(process.env);
  const retentionDays = opts.retentionDays ?? OFFSITE_BACKUP_RETENTION_DAYS;
  const sandboxRoot =
    opts.sandboxRoot ||
    path.join(opts.offsiteRoot, ".sandbox", `offsite-${Date.now()}`);

  const baseFail = (
    code: string,
    detail: string,
    partial: Partial<OffsiteBackupStatus> = {},
  ): OffsiteBackupStatus => ({
    schemaVersion: 1,
    kind: OFFSITE_BACKUP_KIND,
    ok: false,
    enabled,
    finishedAt: new Date().toISOString(),
    startedAt,
    nightlyStamp: partial.nightlyStamp || "",
    nightlyPrimaryRoot: opts.nightlyPrimaryRoot,
    offsiteRoot: opts.offsiteRoot,
    archivePath: partial.archivePath || "",
    archiveBytes: partial.archiveBytes || 0,
    archiveSha256: partial.archiveSha256 || "",
    retentionDays,
    prunedArchives: [],
    restoreDrill: {
      ok: false,
      manifestPresent: false,
      secretsExcluded: true,
      detail: "NOT_RUN",
    },
    errorCode: code,
    errorDetail: scrubDetail(detail),
    source: "01 Human/Goals.md",
    roadmap_item: "michael-rick-offsite-backup-4fb022",
    walls: {
      secretsInLogs: "FORBIDDEN",
      restoreOverLive: "FORBIDDEN",
      onedriveSyncAsBackup: "FORBIDDEN",
    },
    ...partial,
  });

  if (!enabled) {
    const status = baseFail(
      "DISABLED",
      "Set RICK_OFFSITE_BACKUP_ENABLED=1 after configuring passphrase and off-site root",
    );
    await writeStatus(status, opts.hermesHome);
    console.log("OFFSITE_BACKUP=SKIP reason=DISABLED");
    return status;
  }

  if (!opts.passphrase || opts.passphrase.length < 12) {
    const status = baseFail(
      "PASSPHRASE_MISSING",
      "Set RICK_OFFSITE_BACKUP_PASSPHRASE or RICK_OFFSITE_BACKUP_PASSPHRASE_FILE (min 12 chars)",
    );
    await writeStatus(status, opts.hermesHome);
    console.log("OFFSITE_BACKUP=FAIL code=PASSPHRASE_MISSING");
    return status;
  }

  try {
    assertOffsiteDestinationAllowed(opts.offsiteRoot, process.env);
  } catch (e) {
    const status = baseFail("DESTINATION_FORBIDDEN", String((e as Error).message));
    await writeStatus(status, opts.hermesHome);
    console.log(`OFFSITE_BACKUP=FAIL code=DESTINATION_FORBIDDEN`);
    return status;
  }

  let tarballPath = "";
  let archivePath = "";
  try {
    const { stamp, dir } = await resolveNightlyStampDir(
      opts.nightlyPrimaryRoot,
      opts.nightlyStamp,
    );
    await fsp.mkdir(opts.offsiteRoot, { recursive: true, mode: 0o700 });
    await fsp.mkdir(sandboxRoot, { recursive: true, mode: 0o700 });

    tarballPath = path.join(sandboxRoot, `${stamp}.tar.gz`);
    await createTarGz(dir, tarballPath);
    const plain = await fsp.readFile(tarballPath);
    const plainSha256 = sha256(plain);
    const { envelope, ciphertext } = encryptPlaintext(
      plain,
      opts.passphrase,
      stamp,
      plainSha256,
    );
    const archiveBuf = serializeArchive(envelope, ciphertext);
    archivePath = path.join(
      opts.offsiteRoot,
      `rick-offsite-${stamp}${OFFSITE_FILE_EXT}`,
    );
    await fsp.writeFile(archivePath, archiveBuf, { mode: 0o600 });

    const restoreDrill = await runOffsiteRestoreDrill(
      tarballPath,
      plainSha256,
      sandboxRoot,
    );

    // Decrypt round-trip check (isolated)
    const parsed = parseArchive(archiveBuf);
    const roundPlain = decryptCiphertext(
      parsed.envelope,
      parsed.ciphertext,
      opts.passphrase,
    );
    if (sha256(roundPlain) !== plainSha256) {
      restoreDrill.ok = false;
      restoreDrill.detail = "DECRYPT_ROUNDTRIP_FAIL";
    }

    const prunedArchives = await pruneArchives(
      opts.offsiteRoot,
      retentionDays,
      now,
    );

    const status: OffsiteBackupStatus = {
      schemaVersion: 1,
      kind: OFFSITE_BACKUP_KIND,
      ok: restoreDrill.ok,
      enabled: true,
      finishedAt: new Date().toISOString(),
      startedAt,
      nightlyStamp: stamp,
      nightlyPrimaryRoot: opts.nightlyPrimaryRoot,
      offsiteRoot: opts.offsiteRoot,
      archivePath,
      archiveBytes: archiveBuf.length,
      archiveSha256: sha256(archiveBuf),
      retentionDays,
      prunedArchives,
      restoreDrill,
      errorCode: restoreDrill.ok ? null : "RESTORE_DRILL_FAIL",
      errorDetail: restoreDrill.ok ? null : restoreDrill.detail,
      source: "01 Human/Goals.md",
      roadmap_item: "michael-rick-offsite-backup-4fb022",
      walls: {
        secretsInLogs: "FORBIDDEN",
        restoreOverLive: "FORBIDDEN",
        onedriveSyncAsBackup: "FORBIDDEN",
      },
    };

    await writeStatus(status, opts.hermesHome);
    console.log(
      `OFFSITE_BACKUP=${status.ok ? "PASS" : "FAIL"} stamp=${stamp} archive_bytes=${status.archiveBytes} restore=${restoreDrill.ok ? "PASS" : "FAIL"}`,
    );
    return status;
  } catch (e) {
    const status = baseFail("OFFSITE_BACKUP_FAILED", String((e as Error).message), {
      archivePath,
      archiveBytes: archivePath ? (await fsp.stat(archivePath).catch(() => null))?.size || 0 : 0,
    });
    await writeStatus(status, opts.hermesHome);
    console.log(`OFFSITE_BACKUP=FAIL code=${status.errorCode}`);
    return status;
  } finally {
    try {
      await fsp.rm(sandboxRoot, { recursive: true, force: true });
    } catch {
      /* best-effort */
    }
  }
}

export async function loadPassphrase(
  env: NodeJS.ProcessEnv = process.env,
): Promise<string | null> {
  if (env.RICK_OFFSITE_BACKUP_PASSPHRASE) {
    return env.RICK_OFFSITE_BACKUP_PASSPHRASE;
  }
  const file = env.RICK_OFFSITE_BACKUP_PASSPHRASE_FILE;
  if (!file) return null;
  try {
    const text = (await fsp.readFile(file, "utf8")).trim();
    return text || null;
  } catch {
    return null;
  }
}
