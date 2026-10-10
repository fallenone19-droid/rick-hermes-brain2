import path from "node:path";
import os from "node:os";

export function defaultHermesHome(env: NodeJS.ProcessEnv = process.env): string {
  if (env.HERMES_HOME) return path.resolve(env.HERMES_HOME);
  if (env.LOCALAPPDATA) {
    return path.join(env.LOCALAPPDATA, "hermes");
  }
  // WSL / cloud default for Michael's PC mount
  return "/mnt/c/Users/falle/AppData/Local/hermes";
}

export function defaultControlCenterDataDir(
  env: NodeJS.ProcessEnv = process.env,
  cwd = process.cwd(),
): string {
  if (env.CONTROL_CENTER_DATA_DIR) {
    return path.resolve(env.CONTROL_CENTER_DATA_DIR);
  }
  return path.join(cwd, "control-center", "data");
}

export function defaultTrainingDatasetPath(
  env: NodeJS.ProcessEnv = process.env,
  hermesHome?: string,
  cwd = process.cwd(),
): string {
  if (env.RICK_TRAINING_DATASET_PATH) {
    return path.resolve(env.RICK_TRAINING_DATASET_PATH);
  }
  const home = hermesHome || defaultHermesHome(env);
  const underHermes = path.join(home, "memory", "rick-learning-system.json");
  return underHermes;
}

/** Repo fallback when Hermes memory copy is absent. */
export function repoTrainingDatasetFallback(cwd = process.cwd()): string {
  return path.join(cwd, ".hermes", "memory", "rick-learning-system.json");
}

export function defaultPrimaryBackupRoot(
  env: NodeJS.ProcessEnv = process.env,
): string {
  if (env.RICK_BACKUP_PRIMARY) return path.resolve(env.RICK_BACKUP_PRIMARY);
  if (env.LOCALAPPDATA) {
    return path.join(env.LOCALAPPDATA, "Rick", "backups", "nightly");
  }
  return path.join(
    os.homedir(),
    ".local",
    "share",
    "rick",
    "backups",
    "nightly",
  );
}

export function defaultSecondaryBackupRoot(
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  if (env.RICK_BACKUP_SECONDARY === "") return null;
  if (env.RICK_BACKUP_SECONDARY) {
    return path.resolve(env.RICK_BACKUP_SECONDARY);
  }
  // OneDrive second copy (Goals). External drive via RICK_BACKUP_SECONDARY.
  if (env.USERPROFILE || env.HOME) {
    const profile = env.USERPROFILE || env.HOME || "";
    return path.join(
      profile,
      "OneDrive",
      "Desktop",
      "RickBackups",
      "nightly",
    );
  }
  return path.join(
    "/mnt/c/Users/falle/OneDrive/Desktop/RickBackups/nightly",
  );
}

export function nightlyBackupStatusPath(
  hermesHome?: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const home = hermesHome || defaultHermesHome(env);
  return path.join(home, "rick-nightly-backup", "LAST_STATUS.json");
}

export function stampFromDate(d: Date): string {
  const iso = d.toISOString();
  return iso.replace(/[:.]/g, "-").slice(0, 19) + "Z";
}
