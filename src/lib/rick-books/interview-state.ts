import type { SelectedBookConcept } from "./contracts";
import { getSelected } from "./persistence";
import type { Stage2HandoffGate } from "./stage2-contracts";

/** Stage 2 starts only from READY_FOR_AUTHOR_INTERVIEW selected concept. */
export async function requireSelectedConcept(
  conceptId?: string,
): Promise<Stage2HandoffGate> {
  const selected = await getSelected();
  if (!selected) {
    return {
      ok: false,
      blockedReason:
        "BLOCKED: No SelectedBookConcept. Complete Stage 1 selection → READY_FOR_AUTHOR_INTERVIEW.",
      selected: null,
    };
  }
  if (selected.status !== "READY_FOR_AUTHOR_INTERVIEW") {
    return {
      ok: false,
      blockedReason: `BLOCKED: Selected status is ${selected.status}, need READY_FOR_AUTHOR_INTERVIEW.`,
      selected,
    };
  }
  if (conceptId && selected.conceptId !== conceptId) {
    return {
      ok: false,
      blockedReason: `BLOCKED: conceptId mismatch (wanted ${conceptId}, selected ${selected.conceptId}).`,
      selected,
    };
  }
  const required: Array<keyof SelectedBookConcept> = [
    "conceptId",
    "selectedVersion",
    "marketSummary",
    "audience",
    "positioning",
    "hook",
    "genre",
    "bookType",
  ];
  for (const k of required) {
    if (selected[k] == null || selected[k] === "") {
      return {
        ok: false,
        blockedReason: `BLOCKED: SelectedBookConcept missing ${String(k)} — do not invent a concept.`,
        selected,
      };
    }
  }
  return { ok: true, selected };
}
