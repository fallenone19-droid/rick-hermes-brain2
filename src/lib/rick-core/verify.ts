import fs from "node:fs/promises";
import path from "node:path";
import type { VerifyResult } from "@/lib/rick-core/types";

export async function verifyCoreFoundation(): Promise<VerifyResult> {
  const checks: VerifyResult["checks"] = [];
  const paths: Array<[string, string]> = [
    ["locked_plan", path.join(process.cwd(), "rick", "LOCKED-PLAN.md")],
    ["active_phase", path.join(process.cwd(), "rick", "ACTIVE-PHASE.md")],
    ["skills_root", path.join(process.cwd(), ".hermes", "skills")],
    ["memory_dir", path.join(process.cwd(), ".hermes", "memory")],
    ["vault_template_rick", path.join(process.cwd(), "vault", "RICK")],
    ["rick_core_lib", path.join(process.cwd(), "src", "lib", "rick-core")],
    ["research_stub", path.join(process.cwd(), "src", "lib", "rick-core", "research.ts")],
    ["vault_sync_doc", path.join(process.cwd(), "rick", "VAULT-SYNC.md")],
    ["vault_active_phase", path.join(process.cwd(), "vault", "RICK", "Core", "ACTIVE-PHASE.md")],
  ];

  for (const [name, p] of paths) {
    try {
      await fs.access(p);
      checks.push({ name, ok: true, detail: p });
    } catch {
      checks.push({ name, ok: false, detail: `missing: ${p}` });
    }
  }

  try {
    const activeText = await fs.readFile(paths[1][1], "utf8");
    const onPhase0 = /PHASE 0/i.test(activeText);
    checks.push({
      name: "active_is_phase_0",
      ok: onPhase0,
      detail: onPhase0
        ? "ACTIVE-PHASE names Phase 0"
        : "ACTIVE-PHASE not on Phase 0",
    });
  } catch {
    checks.push({
      name: "active_is_phase_0",
      ok: false,
      detail: "could not read ACTIVE-PHASE",
    });
  }

  return { ok: checks.every((c) => c.ok), checks };
}

export function formatVerify(result: VerifyResult): string {
  return [
    `Verify: ${result.ok ? "PASS" : "FAIL"}`,
    ...result.checks.map(
      (c) => `- [${c.ok ? "ok" : "FAIL"}] ${c.name}: ${c.detail}`,
    ),
  ].join("\n");
}
