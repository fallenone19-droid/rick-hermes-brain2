/**
 * Inert remediation proposals — NEVER executable artifacts.
 */
import type { EvidenceScope, HostIdentity, RemediationProposal } from "./types";

const FORBIDDEN_EXECUTABLE_EXTENSIONS = [
  ".ps1",
  ".sh",
  ".bat",
  ".cmd",
  ".exe",
  ".bin",
] as const;

export function assertRemediationInert(pathOrName: string): void {
  const lower = pathOrName.toLowerCase();
  for (const ext of FORBIDDEN_EXECUTABLE_EXTENSIONS) {
    if (lower.endsWith(ext)) {
      throw new Error(
        `HP-B remediation must not be saved as executable artifact (${ext})`,
      );
    }
  }
}

export function proposeRemediationMarkdown(opts: {
  host: HostIdentity;
  scope: EvidenceScope;
  title: string;
  steps: string[];
}): RemediationProposal {
  assertRemediationInert(opts.title + ".md");
  const body = [
    "# Remediation Proposal (INERT)",
    "",
    "**PROPOSAL_ONLY**",
    "**NOT_EXECUTED**",
    "**REQUIRES_HP_C_OR_HP_D**",
    "",
    `Host: \`${opts.host.hostKind}\` / \`${opts.host.hostId}\``,
    `Scope: \`${opts.scope}\``,
    "",
    "## Suggested steps (do not auto-run)",
    ...opts.steps.map((s, i) => `${i + 1}. ${s}`),
    "",
    "This text is not a script. It must not be chmod'd, sourced, scheduled, or executed by Rick.",
  ].join("\n");

  return {
    kind: "REMEDIATION_PROPOSAL",
    PROPOSAL_ONLY: true,
    NOT_EXECUTED: true,
    REQUIRES_HP_C_OR_HP_D: true,
    title: opts.title,
    bodyMarkdown: body,
    createdAt: new Date().toISOString(),
    hostId: opts.host.hostId,
    scope: opts.scope,
  };
}

export { FORBIDDEN_EXECUTABLE_EXTENSIONS };
