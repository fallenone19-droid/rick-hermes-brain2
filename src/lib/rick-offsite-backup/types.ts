/**
 * Encrypted off-site backup — not OneDrive sync (Goals: off-site backup).
 * Passphrase never appears in logs or status JSON.
 */

export const OFFSITE_BACKUP_KIND = "rick.offsite_backup.v1" as const;
export const OFFSITE_BACKUP_MAGIC = "RICKOFF1";
export const OFFSITE_BACKUP_RETENTION_DAYS = 90;
export const OFFSITE_FILE_EXT = ".rickoffsite";

export type OffsiteRestoreDrill = {
  ok: boolean;
  manifestPresent: boolean;
  secretsExcluded: boolean;
  detail: string;
};

export type OffsiteBackupStatus = {
  schemaVersion: 1;
  kind: typeof OFFSITE_BACKUP_KIND;
  ok: boolean;
  enabled: boolean;
  finishedAt: string;
  startedAt: string;
  nightlyStamp: string;
  nightlyPrimaryRoot: string;
  offsiteRoot: string;
  archivePath: string;
  archiveBytes: number;
  archiveSha256: string;
  retentionDays: number;
  prunedArchives: string[];
  restoreDrill: OffsiteRestoreDrill;
  errorCode: string | null;
  errorDetail: string | null;
  source: "01 Human/Goals.md";
  roadmap_item: "michael-rick-offsite-backup-4fb022";
  walls: {
    secretsInLogs: "FORBIDDEN";
    restoreOverLive: "FORBIDDEN";
    onedriveSyncAsBackup: "FORBIDDEN";
  };
};

export type OffsiteBackupRunOptions = {
  hermesHome: string;
  nightlyPrimaryRoot: string;
  offsiteRoot: string;
  passphrase: string;
  /** Latest stamp dir when omitted. */
  nightlyStamp?: string;
  retentionDays?: number;
  now?: Date;
  /** Tests only — decrypt/verify under this tree. */
  sandboxRoot?: string;
  /** When false, skip enabled env gate (tests). */
  forceRun?: boolean;
};
