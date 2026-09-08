import type { BookCompetitionSignal, CompetitionLevel } from "./contracts";
import { competitionSignal } from "./scoring";

export function assessCompetition(opts: {
  competingTitlesHint?: number;
  saturated?: boolean;
  evidenceMissing?: boolean;
  notes?: string;
}): BookCompetitionSignal {
  if (opts.evidenceMissing) {
    return competitionSignal({
      level: "UNKNOWN",
      notes:
        opts.notes ||
        "Competition evidence missing — recorded as UNKNOWN (not LOW)",
    });
  }
  let level: CompetitionLevel = "MEDIUM";
  if (opts.saturated || (opts.competingTitlesHint ?? 0) >= 8) level = "HIGH";
  else if ((opts.competingTitlesHint ?? 0) <= 2) level = "LOW";
  return competitionSignal({
    level,
    notes:
      opts.notes ||
      `Heuristic competition band from public catalog density signals (${level})`,
  });
}
