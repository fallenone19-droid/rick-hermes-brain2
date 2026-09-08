/**
 * Canonical store — wins over worker guesses, stale prompts, Obsidian edits,
 * older chapter summaries, and derived assumptions.
 */
import type { BookBible, CanonFact, CanonFactStatus } from "./stage3-contracts";
import { nowIso } from "./ids";

export function getCanonFact(
  bible: BookBible,
  key: string,
): CanonFact | undefined {
  return bible.canonFacts
    .filter((f) => f.key === key && f.factStatus !== "SUPERSEDED")
    .sort((a, b) => b.version - a.version)[0];
}

export function listCanonByType(
  bible: BookBible,
  entryType: string,
): CanonFact[] {
  return bible.canonFacts.filter(
    (f) => f.entryType === entryType && f.factStatus !== "SUPERSEDED",
  );
}

export function upsertCanonFact(
  bible: BookBible,
  fact: CanonFact,
  opts?: { allowInferencePromotion?: boolean },
): BookBible {
  const existing = getCanonFact(bible, fact.key);
  if (
    existing &&
    existing.factStatus === "CONFIRMED" &&
    fact.factStatus === "INFERRED" &&
    !opts?.allowInferencePromotion
  ) {
    // Do not silently promote / overwrite confirmed with inference
    return bible;
  }
  if (
    existing &&
    existing.value !== fact.value &&
    existing.factStatus === "CONFIRMED" &&
    fact.factStatus === "CONFIRMED"
  ) {
    const conflicted: CanonFact = {
      ...existing,
      factStatus: "CONFLICTED",
      updatedAt: nowIso(),
      unknowns: [
        ...existing.unknowns,
        `Conflict with ${fact.id}: ${existing.value} vs ${fact.value}`,
      ],
    };
    return {
      ...bible,
      canonFacts: [
        conflicted,
        fact,
        ...bible.canonFacts.filter((f) => f.id !== existing.id),
      ],
      updatedAt: nowIso(),
    };
  }
  const superseded = existing
    ? { ...existing, factStatus: "SUPERSEDED" as CanonFactStatus, supersededBy: fact.id, updatedAt: nowIso() }
    : null;
  return {
    ...bible,
    canonFacts: [
      fact,
      ...(superseded ? [superseded] : []),
      ...bible.canonFacts.filter((f) => f.id !== existing?.id),
    ],
    updatedAt: nowIso(),
  };
}

/**
 * Only ACCEPTED_CANON (post Stage 4 acceptance), APPROVED retcon, or
 * EDITORIAL_ACCEPTANCE (post Stage 5 acceptance) may mutate. Raw draft /
 * DRAFT_PROPOSAL / edit PROPOSED / VERIFIED must not alter canon.
 */
export function mayMutateCanon(gate: string): boolean {
  return (
    gate === "ACCEPTED_CANON" ||
    gate === "RETCON_APPROVED" ||
    gate === "EDITORIAL_ACCEPTANCE"
  );
}

export function queryCanon(
  bible: BookBible,
  q: string,
): { facts: CanonFact[]; note: string } {
  const needle = q.toLowerCase();
  const facts = bible.canonFacts.filter(
    (f) =>
      f.factStatus !== "SUPERSEDED" &&
      (f.key.toLowerCase().includes(needle) ||
        f.value.toLowerCase().includes(needle) ||
        f.entryType.toLowerCase().includes(needle)),
  );
  return {
    facts,
    note: "Canonical store is authoritative over Obsidian / prompts / summaries.",
  };
}
