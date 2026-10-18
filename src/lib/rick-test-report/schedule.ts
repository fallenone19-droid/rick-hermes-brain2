/**
 * When the test report is written: once each morning at or after 8 AM New York while the test runs or has just ended (so Michael has it at 8 AM),
 * and once more right after the test's 24 hours are over (the final one). Pure; the doctor keeps the small state file.
 */
export type ReportState = { lastMorning: string; finalDone: boolean };
export const NO_REPORT_YET: ReportState = { lastMorning: "", finalDone: false };

const ZONE = "America/New_York";
function etParts(now: Date): { date: string; hour: number } {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "numeric", hourCycle: "h23" }).formatToParts(now).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) === 24 ? 0 : Number(p.hour) };
}

/** The window of the test from its file, or null when there is no test to report. */
export function testWindow(raw: { started_at?: unknown; hours?: unknown } | null): { start: number; end: number } | null {
  const start = Date.parse(String(raw?.started_at ?? ""));
  if (!Number.isFinite(start)) return null;
  const hours = Number(raw?.hours);
  return { start, end: start + (Number.isFinite(hours) && hours > 0 && hours <= 72 ? hours : 24) * 3_600_000 };
}

export function reportDue(now: Date, win: { start: number; end: number } | null, state: ReportState): "morning" | "final" | null {
  if (!win || now.getTime() < win.start) return null;
  if (now.getTime() >= win.end && !state.finalDone) return "final";
  // After the final report there is nothing more to say; before it, one report each morning from 8 AM ET.
  if (now.getTime() < win.end) {
    const { date, hour } = etParts(now);
    if (hour >= 8 && state.lastMorning !== date) return "morning";
  }
  return null;
}

export function afterReport(state: ReportState, kind: "morning" | "final", now: Date): ReportState {
  return kind === "final" ? { ...state, finalDone: true } : { ...state, lastMorning: etParts(now).date };
}
