/**
 * Claude Max weekly usage backstop (Michael 2026-10-18): if Max is on track to run out before Friday 8 PM ET, the test drops to one worker
 * and Michael is told. Claude Code shows Rick no usage numbers, so (like the Cursor dashboard) the input is a READING Michael gives:
 *   RICK_CLAUDE_MAX.json   { "as_of": "2026-10-18T13:00:00Z", "percent_used": 31, "resets_at": "2026-10-23T00:00:00Z" }
 * resets_at is Friday 8 PM New York time (00:00Z Saturday in daylight time). The week is the 7 days before it.
 */
export type MaxReading = { as_of: string; percent_used: number; resets_at: string };

export type MaxEvaluation = {
  known: boolean;
  onTrackToRunOut: boolean;
  /** Where the week would end if usage keeps the pace so far. */
  projectedPercent: number | null;
  /** The reading is too old to trust (more than 24 hours): ask Michael for a fresh one. */
  stale: boolean;
  line: string;
};

const WEEK_MS = 7 * 24 * 3_600_000;
export const MAX_READING_STALE_HOURS = 24;

export function parseMaxReading(raw: unknown): MaxReading | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const pct = Number(r.percent_used);
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return null;
  if (!Number.isFinite(Date.parse(String(r.as_of))) || !Number.isFinite(Date.parse(String(r.resets_at)))) return null;
  return { as_of: String(r.as_of), percent_used: pct, resets_at: String(r.resets_at) };
}

/** Pure. On track to run out = the pace so far, carried to the reset, reaches 100%. */
export function evaluateMax(reading: MaxReading | null, now: Date): MaxEvaluation {
  if (!reading) return { known: false, onTrackToRunOut: false, projectedPercent: null, stale: true, line: "Claude Max usage: no reading yet (RICK_CLAUDE_MAX.json), so the Max backstop cannot judge." };
  const reset = Date.parse(reading.resets_at);
  const asOf = Date.parse(reading.as_of);
  const stale = now.getTime() - asOf > MAX_READING_STALE_HOURS * 3_600_000;
  const weekStart = reset - WEEK_MS;
  const elapsed = Math.min(WEEK_MS, Math.max(3_600_000, asOf - weekStart));
  const projected = Math.round((reading.percent_used / (elapsed / WEEK_MS)) * 10) / 10;
  const resetPassed = now.getTime() >= reset;
  // A reading from a week that already ended says nothing about this one.
  if (resetPassed) return { known: false, onTrackToRunOut: false, projectedPercent: null, stale: true, line: "Claude Max usage: the last reading is from a week that has ended; send a fresh one." };
  const onTrack = reading.percent_used >= 100 || projected >= 100;
  return {
    known: true,
    onTrackToRunOut: onTrack,
    projectedPercent: projected,
    stale,
    line: `Claude Max usage: ${reading.percent_used}% at ${reading.as_of.slice(0, 16).replace("T", " ")}Z, on pace for about ${projected}% by the Friday 8 PM ET reset${onTrack ? " (on track to run out)" : ""}${stale ? "; the reading is over a day old" : ""}.`,
  };
}
