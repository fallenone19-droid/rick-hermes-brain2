/**
 * Nightly backup of non-git state (Goals: rick-backups).
 * Secrets never appear in logs or unencrypted backup copies.
 */

export const NIGHTLY_BACKUP_KIND = "rick.nightly_backup.v1" as const;
export const NIGHTLY_BACKUP_RETENTION_DAYS = 14;
export const NIGHTLY_BACKUP_TASK_NAME = "RickNightlyBackup";

export type NightlyBackupFileEntry = {
  relativePath: string;
  sha256: string;
  bytes: number;
  included: boolean;
  reason?: string;
};

export type NightlyBackupRestoreDrill = {
  ok: boolean;
  restoredHashMatch: boolean;
  secretsExcluded: boolean;
  detail: string;
};

export type NightlyBackupStatus = {
  schemaVersion: 1;
  kind: typeof NIGHTLY_BACKUP_KIND;
  ok: boolean;
  finishedAt: string;
  startedAt: string;
  stamp: string;
  retentionDays: number;
  primaryRoot: string;
  secondaryRoot: string | null;
  secondaryCopied: boolean;
  envKeyNames: string[];
  envHandling: "EXCLUDED_KEY_NAMES_ONLY";
  files: NightlyBackupFileEntry[];
  restoreDrill: NightlyBackupRestoreDrill;
  prunedPrimary: string[];
  prunedSecondary: string[];
  errorCode: string | null;
  errorDetail: string | null;
  source: "01 Human/Goals.md";
  roadmap_item: "rick-backups";
  walls: {
    secretsInLogs: "FORBIDDEN";
    restoreOverLive: "FORBIDDEN";
    publishBackups: "FORBIDDEN";
  };
};

export type NightlyBackupRunOptions = {
  hermesHome: string;
  controlCenterDataDir: string;
  trainingDatasetPath: string;
  primaryRoot: string;
  secondaryRoot?: string | null;
  retentionDays?: number;
  now?: Date;
  /** When set, operate only under this sandbox (tests). */
  sandboxRoot?: string;
};
