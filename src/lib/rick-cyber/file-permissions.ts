/**
 * Sensitive file permission hardening for Stage 3.
 */

import { chmodSync, existsSync, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";

export type PermissionFinding = {
  path: string;
  mode: string;
  expected: string;
  ok: boolean;
  severity: "INFO" | "WARNING" | "HIGH";
};

function modeOctal(mode: number): string {
  return (mode & 0o777).toString(8).padStart(3, "0");
}

export function hermesPaths(): {
  hermesDir: string;
  memoryDir: string;
  sensitiveFiles: string[];
  sensitiveDirs: string[];
} {
  const hermesDir = join(process.cwd(), ".hermes");
  const memoryDir = join(hermesDir, "memory");
  return {
    hermesDir,
    memoryDir,
    sensitiveDirs: [hermesDir, memoryDir],
    sensitiveFiles: [
      join(memoryDir, "rick-approvals.json"),
      join(memoryDir, "rick-security-events.json"),
      join(memoryDir, "rick-firewall-expected.json"),
      join(memoryDir, "rick-firewall-enforcement.json"),
      join(memoryDir, "rick-security-lockdown.json"),
      join(memoryDir, "rick-config-integrity.json"),
      join(memoryDir, "rick-network-policy.json"),
      join(memoryDir, "rick-tool-approvals.json"),
      join(memoryDir, "rick-firewall-plans.json"),
      join(hermesDir, "config.yaml"),
    ],
  };
}

export function auditSensitivePermissions(): PermissionFinding[] {
  const paths = hermesPaths();
  const findings: PermissionFinding[] = [];

  for (const dir of paths.sensitiveDirs) {
    if (!existsSync(dir)) continue;
    const st = statSync(dir);
    const mode = modeOctal(st.mode);
    const ok = (st.mode & 0o077) === 0; // no group/other
    findings.push({
      path: dir,
      mode: `0${mode}`,
      expected: "0700",
      ok,
      severity: ok ? "INFO" : "HIGH",
    });
  }

  for (const file of paths.sensitiveFiles) {
    if (!existsSync(file)) continue;
    const st = statSync(file);
    const mode = modeOctal(st.mode);
    const ok = (st.mode & 0o077) === 0;
    findings.push({
      path: file,
      mode: `0${mode}`,
      expected: "0600",
      ok,
      severity: ok ? "INFO" : "HIGH",
    });
  }

  return findings;
}

/** Best-effort chmod; returns count hardened. */
export function hardenSensitivePermissions(): { hardened: number; findings: PermissionFinding[] } {
  const paths = hermesPaths();
  let hardened = 0;

  for (const dir of paths.sensitiveDirs) {
    try {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      chmodSync(dir, 0o700);
      hardened += 1;
    } catch {
      /* ignore */
    }
  }

  for (const file of paths.sensitiveFiles) {
    if (!existsSync(file)) continue;
    try {
      chmodSync(file, 0o600);
      hardened += 1;
    } catch {
      /* ignore */
    }
  }

  return { hardened, findings: auditSensitivePermissions() };
}
