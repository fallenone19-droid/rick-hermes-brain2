/**
 * Which alert rows may buzz Michael's phone. Everything else stays in the Alerts list, silent.
 *
 * Push only for: RICK STOPPED (once, then one "working again"), NEEDS MICHAEL (one per PR, never repeated),
 * GAVE UP (a task failed three times), the 8 AM MORNING SUMMARY, and JOB DONE (a finished build was delivered;
 * added 2026-12-27 at Michael's request, obeys the 30-minute cap). QUIET HOURS: a needs-you row that first shows up between 22:00
 * and 07:00 ET does not buzz (Rick stopped still does, at any hour); it stays in Approvals and the 8 AM summary counts it, and it is never
 * pushed later. One decision per row, kept in a small state file,
 * so a row that was decided silent never turns into a push later. At most one push per 30 minutes, except
 * NEEDS MICHAEL and RICK STOPPED. No Discord alerts, no closed-PR alerts, no recovered pairs, no gate ids or hashes.
 */
import { gateIdInAlert } from "./app-alerts.js";

export const PUSH_LIMIT_MS = 30 * 60 * 1000;
/** A row older than this is history, not news: it is never pushed. */
export const FRESH_MS = 2 * 60 * 60 * 1000;
/** A stop that nobody cleared stops suppressing new stop pushes after this long. */
export const STOP_OPEN_MAX_MS = 12 * 60 * 60 * 1000;
/** Needs-you pushes wait for the morning summary between these local hours. */
export const QUIET = Object.freeze({ startHour: 22, endHour: 7, timeZone: "America/New_York" });

const DECIDED_CAP = 300;
/** Not limited by the 30-minute rule: the two Michael named, plus the pair/summary that belong with them. */
const EXEMPT = new Set(["needs-michael", "stopped", "working", "morning", "test"]);

export function emptyPushState() {
  return { decided: {}, told: {}, stopOpen: null, lastPushAt: "" };
}

/** Gate ids and commit hashes never reach a phone message. */
export function plainText(text) {
  return String(text || "")
    .replace(/\bdhg_[a-f0-9]+\b/gi, "")
    .replace(/\b(?=[0-9a-f]*\d)[0-9a-f]{7,40}\b/gi, "")
    .replace(/[^\S\n]{2,}/g, " ")
    .replace(/ +([.,;:])/g, "$1")
    .trim();
}

/** The class of a row: what it is for, whatever wrote it (doctor, watcher, outside guard). */
export function classifyAlert(row) {
  const id = String(row?.id || "");
  const kind = String(row?.kind || "");
  if (kind === "recovered" || kind === "reminder" || kind === "resolve") return "hidden";
  // Discord is retired; a stale approval is Rick's own housekeeping (the new approval is what needs Michael).
  if (/gate-not-posted|identity-stuck|needs-regate|discord/i.test(id)) return "hidden";
  if (kind === "stopped" || /^alert:guard-(no-progress|gave-up|doctor-human|tmp-full)$/.test(id)) return "stopped";
  if (kind === "working") return "working";
  if (kind === "gave-up") return "gave-up";
  if (id === "morning:guard-alive") return "silent";
  if (kind === "morning") return "morning";
  if (kind === "approval") return "needs-michael";
  if (kind === "test" || id === "alert:test") return "test";
  // JOB DONE (2026-12-27, Michael): a finished build was delivered -> buzz once. Subject to the 30-minute cap
  // (not in EXEMPT), so a burst of finishes does not spam; a held one is only delayed, pushed at the next window.
  if (kind === "job-done") return "job-done";
  return "silent";
}

function localHour(now, timeZone) {
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hourCycle: "h23" }).format(now));
  return hour === 24 ? 0 : hour;
}

export function inQuietHours(now, quiet = QUIET) {
  const hour = localHour(now, quiet.timeZone);
  return quiet.startHour > quiet.endHour ? hour >= quiet.startHour || hour < quiet.endHour : hour >= quiet.startHour && hour < quiet.endHour;
}

function ageMs(iso, now) {
  const t = Date.parse(iso || "");
  return Number.isFinite(t) ? now.getTime() - t : Infinity;
}

function whatFrom(body) {
  return plainText(String(body || "").replace(/^Rick (still )?needs you to approve:\s*/i, "").replace(/^\[(GREEN|AMBER)\]\s*/i, "").replace(/^\[RED\]\s*/i, "This one is high risk (red). "));
}

/** One line on what happened, one line on what to do. */
export function plainMessage(cls, row) {
  const body = plainText(row?.body);
  const title = plainText(row?.title);
  if (cls === "needs-michael") {
    return { title: "Rick needs you", body: `${whatFrom(row?.body)}\nOpen Approvals to approve or deny.` };
  }
  if (cls === "stopped" && /^alert:guard-/.test(String(row?.id || ""))) {
    const key = String(row.id).slice("alert:guard-".length);
    if (key === "no-progress") {
      const why = (/because:\s*(.+)$/is.exec(body)?.[1] || "").replace(/^No new worker started:\s*/i, "").replace(/\.$/, "");
      return { title: "Rick has stopped", body: `Rick is not starting new work${why ? `: ${why}` : ""}.\nOpen Home to see what to do.` };
    }
    if (key === "tmp-full") return { title: "Rick has stopped", body: "The PC's temporary space is almost full, so Rick stopped new work.\nFree up disk space on the PC, then open Home." };
    return { title: "Rick has stopped", body: "Rick's watchdog could not get Rick going again.\nRestart the PC, then open Home to check." };
  }
  return { title: title || "Rick", body };
}

export function screenForClass(cls, fallback) {
  if (cls === "needs-michael") return "Approvals";
  if (cls === "stopped" || cls === "working" || cls === "gave-up" || cls === "morning") return "Home";
  return fallback || "Alerts";
}

/**
 * rows: shaped alert rows (id, kind, title, body, screen, at, revision).
 * ctx: { pendingGates: Map<gateId, prNumber|null>, now }. state: the saved push state (null on the very first run).
 * Returns { rows (hidden ones removed, each with push true/false), state }.
 */
export function applyPushPolicy(rows, ctx, state, now = new Date()) {
  const first = !state;
  const next = JSON.parse(JSON.stringify(state || emptyPushState()));
  next.decided ||= {};
  next.told ||= {};
  if (next.stopOpen && ageMs(next.stopOpen.at, now) > STOP_OPEN_MAX_MS) next.stopOpen = null;
  const pending = ctx?.pendingGates || new Map();
  const quiet = inQuietHours(now);
  const out = [];
  // Rows written before "resolve" existed: an alert that has a newer "recovered" row is over, so it is not listed either.
  const recoveredAt = new Map();
  for (const row of rows) if (row.kind === "recovered") recoveredAt.set(String(row.id).slice("recovered:".length), String(row.at || ""));
  const ordered = [...rows].sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")));
  for (const row of ordered) {
    const cls = classifyAlert(row);
    if (cls === "hidden") continue;
    if (row.kind === "alert" && String(recoveredAt.get(String(row.id).slice("alert:".length)) || "") > String(row.at || "")) continue;
    const gate = gateIdInAlert(row.id) || (row.kind === "approval" ? String(row.id) : "");
    if (cls === "needs-michael" && !pending.has(gate)) continue;
    const key = `${row.id}@${row.revision}`;
    let push = next.decided[key];
    let held = false;
    if (push === undefined) {
      push = false;
      const told = `pr:${pending.get(gate) ?? gate}`;
      // A stop is only a row while it stands (the doctor removes it when Rick can launch again), so it is never "too old" to tell
      // Michael about: a phone that was off all night still hears about it. Everything else older than FRESH_MS is history.
      const stale = cls === "stopped" ? false : ageMs(row.at, now) > FRESH_MS;
      if (first || stale) {
        // History (the very first run, or an old row): remember it, never push it.
        if (cls === "needs-michael") next.told[told] = row.at || now.toISOString();
        if (cls === "stopped" && first && ageMs(row.at, now) <= FRESH_MS) next.stopOpen = { at: row.at || now.toISOString() };
      } else if (!EXEMPT.has(cls) && ageMs(next.lastPushAt, now) < PUSH_LIMIT_MS) {
        // The 30-minute rule only ever applies to the classes that are not exempt, and it is checked BEFORE any state changes,
        // so holding a push back can never leave a stop "open" that nobody was told about. A held-back row is only DELAYED: it is
        // not decided yet, so the next check after the window pushes it (until it is older than FRESH_MS, then it is history).
        held = true;
      } else if (cls === "needs-michael") {
        if (!next.told[told]) {
          next.told[told] = row.at || now.toISOString();
          push = !quiet;
        }
      } else if (cls === "stopped") {
        if (!next.stopOpen) {
          next.stopOpen = { at: now.toISOString() };
          push = true;
        }
      } else if (cls === "working") {
        if (next.stopOpen) {
          next.stopOpen = null;
          push = true;
        }
      } else if (cls !== "silent") {
        push = true;
      }
      if (push) next.lastPushAt = now.toISOString();
      if (!held) next.decided[key] = push;
    }
    // A working-again row that told nobody (nothing was stopped) is not worth a line in the list.
    if (cls === "working" && !push) continue;
    const message = push || cls === "needs-michael" || cls === "stopped" ? plainMessage(cls, row) : { title: plainText(row.title) || "Rick", body: plainText(row.body) };
    out.push({ ...row, title: message.title, body: message.body, screen: screenForClass(cls, row.screen), class: cls, push });
  }
  const keys = Object.keys(next.decided);
  if (keys.length > DECIDED_CAP) for (const k of keys.slice(0, keys.length - DECIDED_CAP)) delete next.decided[k];
  return { rows: out, state: next };
}
