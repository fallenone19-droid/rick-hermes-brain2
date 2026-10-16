import path from "node:path";
import {
  defaultHermesHome,
  defaultPrimaryBackupRoot,
} from "../rick-nightly-backup/paths";

export function defaultOffsiteBackupRoot(
  env: NodeJS.ProcessEnv = process.env,
): string {
  if (env.RICK_OFFSITE_BACKUP_ROOT) {
    return path.resolve(env.RICK_OFFSITE_BACKUP_ROOT);
  }
  if (env.LOCALAPPDATA) {
    return path.join(env.LOCALAPPDATA, "Rick", "backups", "offsite-encrypted");
  }
  return path.join(
    process.env.HOME || "/tmp",
    ".local",
    "share",
    "rick",
    "backups",
    "offsite-encrypted",
  );
}

export function offsiteBackupStatusPath(
  hermesHome?: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const home = hermesHome || defaultHermesHome(env);
  return path.join(home, "rick-offsite-backup", "LAST_STATUS.json");
}

export function isOffsiteBackupEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return env.RICK_OFFSITE_BACKUP_ENABLED === "1";
}

export function readPassphraseFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  if (env.RICK_OFFSITE_BACKUP_PASSPHRASE) {
    return env.RICK_OFFSITE_BACKUP_PASSPHRASE;
  }
  const file = env.RICK_OFFSITE_BACKUP_PASSPHRASE_FILE;
  if (!file) return null;
  return null; // file read happens in run.ts (async)
}

export function defaultNightlyPrimaryRoot(
  env: NodeJS.ProcessEnv = process.env,
): string {
  return defaultPrimaryBackupRoot(env);
}

/** OneDrive Desktop sync folders are not an off-site backup destination. */
export function isOneDriveSyncPath(p: string): boolean {
  const norm = p.replace(/\\/g, "/").toLowerCase();
  return norm.includes("/onedrive/");
}

export function assertOffsiteDestinationAllowed(
  offsiteRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): void {
  if (env.RICK_OFFSITE_ALLOW_ONEDRIVE === "1") return;
  if (isOneDriveSyncPath(offsiteRoot)) {
    throw new Error(
      "OFFSITE_ONEDRIVE_FORBIDDEN: use an encrypted archive on external media or upload manually — OneDrive sync is not off-site backup",
    );
  }
}
