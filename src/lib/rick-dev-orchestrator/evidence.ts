/**
 * Evidence capture + scope-creep detection + secret-safe summaries.
 */
import { redactSecretsInText } from "@/lib/rick-cyber/redact";
import type { CommandResult, StageSpec } from "./contracts";

export function summarizeOutput(raw: string, max = 800): string {
  const cleaned = redactSecretsInText(raw || "");
  const lines = cleaned.split("\n").filter(Boolean);
  const tail = lines.slice(-12).join("\n");
  return tail.slice(0, max);
}

export function detectScopeCreep(
  filesChanged: string[],
  spec: StageSpec | null,
): string[] {
  const flags: string[] = [];
  const deny =
    spec?.scopeDenyPrefixes ??
    [
      "src/lib/rick-cyber/policy",
      "src/lib/rick-autonomy/gate",
      ".env",
    ];
  for (const f of filesChanged) {
    for (const d of deny) {
      if (f.includes(d) || f.startsWith(d)) {
        flags.push(`SCOPE_CREEP_DETECTED: ${f} matches deny ${d}`);
      }
    }
  }
  // Unrelated security policy edits are always creep for non-security lanes
  if (spec && spec.lane !== "security") {
    for (const f of filesChanged) {
      if (/rick-cyber\/policy|autonomy\/gate|executeToolWithPolicy/i.test(f)) {
        flags.push(`SCOPE_CREEP_DETECTED: security/autonomy policy touch ${f}`);
      }
    }
  }
  return [...new Set(flags)];
}

export function commandEvidence(r: CommandResult): string {
  return redactSecretsInText(
    `${r.command} ${r.args.join(" ")} → exit ${r.exitCode} (${r.durationMs}ms) ${r.ok ? "PASS" : "FAIL"}: ${r.summary}`,
  );
}
