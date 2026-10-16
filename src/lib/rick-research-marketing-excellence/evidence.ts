import type { EvidenceRef } from "./types";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function parseCheckedDate(checked: string): Date | null {
  if (!DATE_RE.test(checked)) return null;
  const d = new Date(`${checked}T12:00:00Z`);
  return Number.isFinite(d.getTime()) ? d : null;
}

export function evidenceAgeDays(checked: string, now = new Date()): number | null {
  const d = parseCheckedDate(checked);
  if (!d) return null;
  return Math.floor((now.getTime() - d.getTime()) / (24 * 60 * 60 * 1000));
}

export function isStalePlatformEvidence(checked: string, now = new Date()): boolean {
  const age = evidenceAgeDays(checked, now);
  if (age == null) return true;
  return age > 90;
}

export function validateEvidenceRef(ref: EvidenceRef, opts: { now?: Date } = {}): string[] {
  const errors: string[] = [];
  const now = opts.now ?? new Date();
  if (!ref.source?.trim()) errors.push("evidence missing source");
  if (!parseCheckedDate(ref.checked)) errors.push(`invalid checked date: ${ref.checked}`);
  if (ref.kind !== "fact" && ref.kind !== "opinion") errors.push("evidence kind must be fact or opinion");
  if (parseCheckedDate(ref.checked) && isStalePlatformEvidence(ref.checked, now)) {
    errors.push(`[STALE] evidence older than 90 days: ${ref.checked}`);
  }
  return errors;
}

/** Money- or publish-dependent claims need two independent sources (facts preferred). */
export function validateMoneyDependentEvidence(evidence: EvidenceRef[]): string[] {
  const errors: string[] = [];
  if (evidence.length < 2) {
    errors.push("[SINGLE SOURCE] money-dependent claim needs two independent sources");
    return errors;
  }
  const facts = evidence.filter((e) => e.kind === "fact");
  if (facts.length < 1) {
    errors.push("at least one fact source required among the two");
  }
  const sources = new Set(evidence.map((e) => e.source.trim().toLowerCase()));
  if (sources.size < 2) {
    errors.push("sources must be independent (distinct source names)");
  }
  for (const e of evidence) errors.push(...validateEvidenceRef(e));
  return errors;
}
