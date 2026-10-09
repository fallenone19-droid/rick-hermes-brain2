/**
 * Quiet hours: 22:00–07:00 America/Indianapolis.
 * Gates created during quiet hours are queued; flush at 07:00 as one batch.
 * Already-posted gates remain clickable.
 */
import { QUIET_HOURS } from "./policy";
import type { QuietHoursSnapshot } from "./types";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Local wall-clock parts in America/Indianapolis for an instant. */
export function indianapolisParts(now: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  label: string;
} {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: QUIET_HOURS.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = Object.fromEntries(
    fmt.formatToParts(now).map((p) => [p.type, p.value]),
  ) as Record<string, string>;
  // hour12:false can still yield "24" in some engines for midnight — normalize.
  let hour = Number(parts.hour);
  if (hour === 24) hour = 0;
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  const minute = Number(parts.minute);
  const second = Number(parts.second);
  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    label: `${year}-${pad2(month)}-${pad2(day)} ${pad2(hour)}:${pad2(minute)}:${pad2(second)} ${QUIET_HOURS.timezone}`,
  };
}

/**
 * Quiet hours window: [22:00, 07:00) local — i.e. hour >= 22 OR hour < 7.
 */
export function isQuietHours(now: Date = new Date()): boolean {
  const { hour } = indianapolisParts(now);
  return hour >= QUIET_HOURS.startHour || hour < QUIET_HOURS.endHour;
}

/**
 * Next local 07:00 America/Indianapolis as UTC Date.
 * Uses iterative search (DST-safe) rather than fixed offsets.
 */
export function nextQuietHoursFlushAt(now: Date = new Date()): Date {
  // Search forward up to 48h in 1-minute steps for local hour==7 minute==0
  // after leaving quiet hours, or the upcoming 07:00 boundary.
  const startMs = now.getTime();
  for (let i = 0; i < 60 * 48; i++) {
    const cand = new Date(startMs + i * 60_000);
    const p = indianapolisParts(cand);
    if (p.hour === QUIET_HOURS.endHour && p.minute === 0) {
      // If currently outside quiet hours and already past today's 07:00,
      // continue until we hit a 07:00 that ends a quiet period — but for
      // "next flush" while IN quiet hours we want the coming 07:00; while
      // OUTSIDE we still report the next 07:00 (informational).
      return cand;
    }
  }
  // Fallback: +24h
  return new Date(startMs + 24 * 60 * 60_000);
}

/** True when a previously posted gate should remain interactive. */
export function alreadyPostedStaysClickableDuringQuietHours(): true {
  return true;
}

export function snapshotQuietHours(now: Date = new Date()): QuietHoursSnapshot {
  const parts = indianapolisParts(now);
  const flush = nextQuietHoursFlushAt(now);
  return {
    timezone: QUIET_HOURS.timezone,
    startHour: QUIET_HOURS.startHour,
    endHour: QUIET_HOURS.endHour,
    nowIso: now.toISOString(),
    localTimeLabel: parts.label,
    inQuietHours: isQuietHours(now),
    nextFlushAtIso: flush.toISOString(),
  };
}

/** Whether Discord post is allowed right now for a newly created gate. */
export function mayPostGateNow(now: Date = new Date()): {
  allow: boolean;
  reason: "OUTSIDE_QUIET_HOURS" | "QUIET_HOURS_QUEUE" | "QUIET_HOURS_DISABLED";
  quiet: QuietHoursSnapshot;
} {
  const quiet = snapshotQuietHours(now);
  // Test / explicit override — never used for live PC wake (unset there).
  if (process.env.RICK_HUMAN_GATE_QUIET_HOURS === "0") {
    return { allow: true, reason: "QUIET_HOURS_DISABLED", quiet };
  }
  if (quiet.inQuietHours) {
    return { allow: false, reason: "QUIET_HOURS_QUEUE", quiet };
  }
  return { allow: true, reason: "OUTSIDE_QUIET_HOURS", quiet };
}
