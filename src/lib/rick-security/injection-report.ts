import { recordSecurityEvent } from "@/lib/rick-cyber/monitoring";

/** Report injection-shaped signals to Michael via the security event log (no untrusted body). */
export async function reportInjectionSignals(
  source: string,
  reasons: readonly string[],
): Promise<void> {
  if (!reasons.length) return;
  const label = String(source || "external").replace(/[\r\n]/g, " ").slice(0, 120);
  await recordSecurityEvent(
    "PROMPT_INJECTION_SIGNAL",
    `Untrusted content signals (${reasons.join(",")}) source=${label}`,
    `reasons=${reasons.join(",")}`,
    "WARNING",
  );
}
