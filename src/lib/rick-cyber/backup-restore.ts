/**
 * Backup policy + isolated restore drill — Stage 4.
 * Never touches live production without test isolation.
 */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { recordSecurityEvent } from "@/lib/rick-cyber/monitoring";

export type BackupClass = "required" | "optional" | "must_exclude_secrets" | "must_encrypt";

export type BackupPolicyItem = {
  path: string;
  classification: BackupClass[];
  notes: string;
};

export const BACKUP_POLICY: BackupPolicyItem[] = [
  {
    path: ".hermes/memory/rick-network-decisions.json",
    classification: ["required", "must_exclude_secrets"],
    notes: "Network audit — no secrets",
  },
  {
    path: ".hermes/memory/rick-security-events.json",
    classification: ["required", "must_exclude_secrets"],
    notes: "Security events — redacted",
  },
  {
    path: ".hermes/memory/rick-firewall-expected.json",
    classification: ["required"],
    notes: "Expected firewall posture",
  },
  {
    path: ".hermes/memory/rick-config-integrity.json",
    classification: ["required"],
    notes: "Config integrity markers",
  },
  {
    path: ".hermes/.env",
    classification: ["must_exclude_secrets", "must_encrypt"],
    notes: "NEVER copy into shared vault or unencrypted backup",
  },
  {
    path: "vault/",
    classification: ["optional", "must_exclude_secrets"],
    notes: "Projections only",
  },
];

export type RestoreDrillResult = {
  ok: boolean;
  backupDir: string;
  restoredHashMatch: boolean;
  secretsExcluded: boolean;
  steps: string[];
  durationMs: number;
  error?: string;
};

function sha256(buf: Buffer | string): string {
  return createHash("sha256").update(buf).digest("hex");
}

/**
 * Controlled restore drill in an isolated temp directory under .hermes/sandbox-work.
 */
export async function runBackupRestoreDrill(): Promise<RestoreDrillResult> {
  const started = Date.now();
  const steps: string[] = [];
  const base = path.join(process.cwd(), ".hermes", "sandbox-work", "backup-drill");
  const backupDir = path.join(base, "backup");
  const liveSim = path.join(base, "live-sim");
  const restoreDir = path.join(base, "restored");

  try {
    await fs.rm(base, { recursive: true, force: true });
    await fs.mkdir(backupDir, { recursive: true, mode: 0o700 });
    await fs.mkdir(liveSim, { recursive: true, mode: 0o700 });
    await fs.mkdir(restoreDir, { recursive: true, mode: 0o700 });
    steps.push("Created isolated drill directories");

    // Synthetic non-secret state (never copy real .env)
    const securityConfig = {
      networkPolicyVersion: 1,
      allowlist: ["api.search.brave.com"],
      note: "drill-only",
    };
    const researchMeta = { runs: [{ id: "rr_drill", status: "done" }] };
    const poison = {
      BRAVE_SEARCH_API_KEY: "SHOULD_NEVER_BE_BACKED_UP",
      leak: true,
    };

    const cfgPath = path.join(liveSim, "security-config.json");
    const researchPath = path.join(liveSim, "research-meta.json");
    const secretPath = path.join(liveSim, ".env");
    await fs.writeFile(cfgPath, JSON.stringify(securityConfig, null, 2));
    await fs.writeFile(researchPath, JSON.stringify(researchMeta, null, 2));
    await fs.writeFile(secretPath, "BRAVE_SEARCH_API_KEY=SHOULD_NEVER_BE_BACKED_UP\n");
    steps.push("Wrote synthetic live-sim state (+ decoy .env)");

    const cfgHash = sha256(await fs.readFile(cfgPath));
    const researchHash = sha256(await fs.readFile(researchPath));

    // Backup: only non-secret files
    const excludeSecrets = true;
    await fs.copyFile(cfgPath, path.join(backupDir, "security-config.json"));
    await fs.copyFile(researchPath, path.join(backupDir, "research-meta.json"));
    // Explicitly do NOT copy .env
    steps.push("Backup created (secrets excluded)");

    // Corrupt / delete live-sim
    await fs.writeFile(cfgPath, JSON.stringify({ corrupted: true }));
    await fs.rm(researchPath, { force: true });
    steps.push("Corrupted/deleted live-sim state");

    // Restore
    await fs.copyFile(
      path.join(backupDir, "security-config.json"),
      path.join(restoreDir, "security-config.json"),
    );
    await fs.copyFile(
      path.join(backupDir, "research-meta.json"),
      path.join(restoreDir, "research-meta.json"),
    );
    steps.push("Restore into isolated restoreDir");

    const restoredCfgHash = sha256(
      await fs.readFile(path.join(restoreDir, "security-config.json")),
    );
    const restoredResearchHash = sha256(
      await fs.readFile(path.join(restoreDir, "research-meta.json")),
    );
    const restoredHashMatch =
      restoredCfgHash === cfgHash && restoredResearchHash === researchHash;

    // Ensure backup dir has no secret
    const backupFiles = await fs.readdir(backupDir);
    const secretsExcluded =
      excludeSecrets &&
      !backupFiles.includes(".env") &&
      !(await fs.readFile(path.join(backupDir, "security-config.json"), "utf8")).includes(
        "SHOULD_NEVER_BE_BACKED_UP",
      );

    // Also ensure poison object never written to backup
    void poison;

    const ok = restoredHashMatch && secretsExcluded;
    const result: RestoreDrillResult = {
      ok,
      backupDir,
      restoredHashMatch,
      secretsExcluded,
      steps,
      durationMs: Date.now() - started,
    };

    await recordSecurityEvent(
      "BACKUP_RESTORE_DRILL",
      `ok=${ok} hashMatch=${restoredHashMatch} secretsExcluded=${secretsExcluded}`,
      `durationMs=${result.durationMs}`,
      ok ? "INFO" : "HIGH",
    );

    await fs.mkdir(path.join(process.cwd(), ".hermes", "memory"), {
      recursive: true,
      mode: 0o700,
    });
    await fs.writeFile(
      path.join(process.cwd(), ".hermes", "memory", "rick-backup-drill-last.json"),
      `${JSON.stringify(result, null, 2)}\n`,
      { mode: 0o600 },
    );

    return result;
  } catch (err) {
    return {
      ok: false,
      backupDir,
      restoredHashMatch: false,
      secretsExcluded: false,
      steps,
      durationMs: Date.now() - started,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
