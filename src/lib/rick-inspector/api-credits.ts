/**
 * Optional: the Inspector pays for its Claude calls from the API credits instead of the login's plan usage.
 * Michael pastes a key into hermes/INSPECTOR_API_KEY.txt and sets "enabled" in hermes/RICK_INSPECTOR_API.json.
 * The key is read only here, goes only into the inspector's own `claude -p` environment, and never into a log, card or error.
 */
import fs from "node:fs";
import path from "node:path";

export const KEY_SLOT_FILE = "INSPECTOR_API_KEY.txt";
export const API_SETTINGS_FILE = "RICK_INSPECTOR_API.json";
export const API_SPEND_FILE = path.join("rick-inspections", "api-spend.jsonl");

export type ApiSettings = { enabled: boolean; monthlyBudgetUsd: number; warnAtPercent: number; switchBackAtPercent: number; /** Day of the month (UTC, 1 to 28) the credits renew: spend is counted from the latest renewal. */ cycleStartsOn: number; whenBudgetUsed: "login" };
// Michael, 2026-10-27: "spend cap at the credit amount" (so 100 percent of the budget, not 90), with an automatic fallback to the Max plan login.
export const DEFAULT_API_SETTINGS: ApiSettings = { enabled: false, monthlyBudgetUsd: 100, warnAtPercent: 70, switchBackAtPercent: 100, cycleStartsOn: 1, whenBudgetUsed: "login" };

const KEY_LINE = /^sk-ant-[A-Za-z0-9_-]{20,}$/;

/** The key from the slot's text: lines starting with # are notes; only one line shaped like a key counts. */
export function parseKeySlot(text: string): { state: "unset" | "malformed" | "set"; key: string | null } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  if (lines.length === 0) return { state: "unset", key: null };
  if (lines.length === 1 && KEY_LINE.test(lines[0]!)) return { state: "set", key: lines[0]! };
  return { state: "malformed", key: null };
}

/** Replace anything shaped like an API key, so no log line or card can carry one. */
export function scrubKeys(text: string): string {
  return text.replace(/sk-ant-[A-Za-z0-9_-]{6,}/g, "[key removed]");
}

export function readApiSettings(home: string): ApiSettings {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(home, API_SETTINGS_FILE), "utf8")) as Partial<ApiSettings>;
    const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && v >= lo && v <= hi ? v : d);
    return {
      enabled: raw.enabled === true,
      monthlyBudgetUsd: num(raw.monthlyBudgetUsd, 1, 100000, DEFAULT_API_SETTINGS.monthlyBudgetUsd),
      warnAtPercent: num(raw.warnAtPercent, 1, 100, DEFAULT_API_SETTINGS.warnAtPercent),
      switchBackAtPercent: num(raw.switchBackAtPercent, 1, 100, DEFAULT_API_SETTINGS.switchBackAtPercent),
      cycleStartsOn: Math.floor(num(raw.cycleStartsOn, 1, 28, DEFAULT_API_SETTINGS.cycleStartsOn)),
      whenBudgetUsed: "login",
    };
  } catch {
    return { ...DEFAULT_API_SETTINGS };
  }
}

export type SpendRow = { at: string; pr?: string; costUsd: number };

/** Rows of the spend file, one line at a time. A line that does not read is skipped and flagged: the total can no longer be trusted. A missing file is simply empty. */
export function readSpend(home: string): { rows: SpendRow[]; damaged: boolean } {
  let text: string;
  try {
    text = fs.readFileSync(path.join(home, API_SPEND_FILE), "utf8");
  } catch (e) {
    return { rows: [], damaged: (e as NodeJS.ErrnoException).code !== "ENOENT" };
  }
  const rows: SpendRow[] = [];
  let damaged = false;
  for (const line of text.split("\n").filter(Boolean)) {
    try {
      const r = JSON.parse(line) as SpendRow;
      if (typeof r.costUsd === "number" && typeof r.at === "string") rows.push(r);
      else damaged = true;
    } catch {
      damaged = true;
    }
  }
  return { rows, damaged };
}

export function recordSpend(home: string, row: SpendRow): void {
  const file = path.join(home, API_SPEND_FILE);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${JSON.stringify(row)}\n`);
}

/** Midnight UTC of the latest renewal day on or before `now`. */
export function cycleStart(now: Date, day: number): Date {
  const thisMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), day));
  return thisMonth.getTime() <= now.getTime() ? thisMonth : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, day));
}

/** Dollars spent through the key since the latest renewal. */
export function cycleSpend(rows: SpendRow[], now: Date, day = 1): { usd: number; calls: number } {
  const from = cycleStart(now, day).toISOString();
  const mine = rows.filter((r) => r.at >= from);
  return { usd: mine.reduce((sum, r) => sum + r.costUsd, 0), calls: mine.length };
}

/** A call that was killed on the time limit never reports its cost: count this cycle's average call (one dollar when there is none yet), so the budget is not under-counted. */
export function estimateUnfinishedCost(rows: SpendRow[], now: Date, day = 1): number {
  const { usd, calls } = cycleSpend(rows, now, day);
  return calls ? usd / calls : 1;
}

/* ---------- a key that failed ---------- */

export type KeyState = { state: "rejected" | "credits" | "damaged"; at: string; slotMtimeMs: number | null };
export const KEY_STATE_FILE = path.join("rick-inspections", "api-key-state.json");

/** Why a call through the key came back unavailable. "other" (a network error, a plain rate limit) falls back for that call only. */
export function classifyKeyFailure(detail: string): "rejected" | "credits" | "other" {
  // Patterns tied to an error message, not a bare number: the detail can hold the grading's own text (a pull request numbered 401 must not read as a rejected key).
  if (/credit balance|insufficient (?:credit|fund)|purchase credits|out of credits|payment required|billing (?:error|issue)|api error[: ]+402/i.test(detail)) return "credits";
  if (/invalid[ _-]?(?:x-)?api[ _-]?key|authentication[_ ]error|permission[_ ]error|api error[: ]+40[13]\b|status(?: code)?[: ]+40[13]\b/i.test(detail)) return "rejected";
  return "other";
}

/** null = no state file. A file that exists but cannot be read counts as "damaged": the key stays off rather than being tried on every grading. */
export function readKeyState(home: string): KeyState | null {
  let text: string;
  try {
    text = fs.readFileSync(path.join(home, KEY_STATE_FILE), "utf8");
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "ENOENT" ? null : { state: "damaged", at: new Date().toISOString(), slotMtimeMs: null };
  }
  try {
    const k = JSON.parse(text) as KeyState;
    return k && (k.state === "rejected" || k.state === "credits") && typeof k.at === "string" ? k : { state: "damaged", at: new Date().toISOString(), slotMtimeMs: null };
  } catch {
    return { state: "damaged", at: new Date().toISOString(), slotMtimeMs: null };
  }
}

export function writeKeyState(home: string, s: KeyState): void {
  const f = path.join(home, KEY_STATE_FILE);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, `${JSON.stringify(s)}\n`);
}

/* ---------- one line per grading ---------- */

export type SignIn = { at: string; label?: string; with: "api-key" | "login"; reason: string; costUsd?: number | null; /** false: the grading did not finish on this sign-in either. */ ok?: boolean };
export const SIGNINS_FILE = path.join("rick-inspections", "signins.jsonl");
export const SIGNINS_SEEN_FILE = path.join("rick-inspections", "signins.seen");

export function recordSignIn(home: string, row: SignIn): void {
  try {
    const f = path.join(home, SIGNINS_FILE);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.appendFileSync(f, `${JSON.stringify(row)}\n`);
  } catch {
    /* a missing trace must never stop an inspection */
  }
}

export function signInLine(r: SignIn): string {
  const who = r.label ? `the grading of ${r.label}` : "a grading";
  if (r.ok === false) return `Inspector: ${who} did not finish (${r.with === "login" ? "the Max plan login" : "the API key"}: ${r.reason}).`;
  return r.with === "api-key"
    ? `Inspector: ${who} used the API key${typeof r.costUsd === "number" ? ` ($${r.costUsd.toFixed(2)})` : ""}.`
    : `Inspector: ${who} used the Max plan login (${r.reason}).`;
}

/** The sign-in rows the doctor has not said yet, as log lines; marks them as said. */
export function takeUnseenSignInLines(home: string): string[] {
  let rows: SignIn[] = [];
  let unreadable = 0;
  try {
    for (const l of fs.readFileSync(path.join(home, SIGNINS_FILE), "utf8").split("\n").filter(Boolean)) {
      try {
        rows.push(JSON.parse(l) as SignIn);
      } catch {
        unreadable += 1;
      }
    }
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "ENOENT" ? [] : ["Inspector: the sign-in log (rick-inspections/signins.jsonl) cannot be read, so gradings are not listed here."];
  }
  let seen = 0;
  try {
    seen = Number(fs.readFileSync(path.join(home, SIGNINS_SEEN_FILE), "utf8")) || 0;
  } catch {
    seen = 0;
  }
  if (seen > rows.length) seen = 0;
  const fresh = rows.slice(seen);
  if (fresh.length) {
    try {
      fs.writeFileSync(path.join(home, SIGNINS_SEEN_FILE), String(rows.length));
    } catch {
      /* said again next pass */
    }
  }
  const lines = fresh.slice(-20).map(signInLine);
  const head = [
    ...(unreadable ? [`Inspector: ${unreadable} row${unreadable === 1 ? "" : "s"} of the sign-in log could not be read.`] : []),
    ...(fresh.length > 20 ? [`Inspector: ${fresh.length - 20} earlier gradings are not listed here (see rick-inspections/signins.jsonl).`] : []),
  ];
  return [...head, ...lines];
}

export type AuthChoice = { use: "api"; key: string; line: string; warn: boolean } | { use: "login"; line: string | null; /** Short words for the doctor log: why the login is used. */ reason?: string };

/** Pure: which way the next inspection signs in. Never throws; any doubt means the login, as before this feature existed. */
export function chooseInspectorAuth(opts: { settings: ApiSettings; slotText: string | null; spend: SpendRow[]; spendDamaged?: boolean; keyState?: KeyState | null; slotMtimeMs?: number | null; now: Date }): AuthChoice {
  const { settings } = opts;
  if (!settings.enabled) return { use: "login", line: null };
  const slot = parseKeySlot(opts.slotText ?? "");
  if (slot.state !== "set" || !slot.key) {
    return { use: "login", line: `Inspector API credits are switched on but the key slot is ${slot.state === "malformed" ? "not a key" : "empty"}: using the login.`, reason: "API key not set up" };
  }
  // A spend record that cannot be read means the total is unknown: never spend on a total of zero.
  if (opts.spendDamaged) return { use: "login", line: "Inspector API credits: the spend file is damaged, so the total is unknown: using the login.", reason: "spend file problem" };
  // A key that failed stays off: a rejected one until the slot file is replaced, one with no credits left until the next renewal.
  const ks = opts.keyState;
  if (ks?.state === "damaged") return { use: "login", line: "Inspector API credits: the key state file (rick-inspections/api-key-state.json) cannot be read: using the login. Delete it to try the key again.", reason: "key state file unreadable" };
  if (ks?.state === "rejected" && (opts.slotMtimeMs ?? 0) <= (ks.slotMtimeMs ?? 0)) return { use: "login", line: `Inspector API credits: the key was rejected on ${ks.at.slice(0, 16)}Z; replace the slot file to try again: using the login.`, reason: "key rejected" };
  if (ks?.state === "credits" && ks.at >= cycleStart(opts.now, settings.cycleStartsOn).toISOString()) return { use: "login", line: `Inspector API credits: the credits ran out on ${ks.at.slice(0, 16)}Z; the API key is tried again after the next renewal: using the login.`, reason: "credits used up" };
  const { usd, calls } = cycleSpend(opts.spend, opts.now, settings.cycleStartsOn);
  const pct = (usd / settings.monthlyBudgetUsd) * 100;
  const text = `Inspector on API credits: $${usd.toFixed(2)} of $${settings.monthlyBudgetUsd} this cycle (${calls} calls)`;
  if (pct >= settings.switchBackAtPercent) return { use: "login", line: `${text}. Switch-back point (${settings.switchBackAtPercent}%) reached: using the login until the credits renew.`, reason: "credits used up" };
  const warn = pct >= settings.warnAtPercent;
  return { use: "api", key: slot.key, line: warn ? `${text}. ${settings.warnAtPercent}% of the budget is used; at ${settings.switchBackAtPercent}% the login takes over.` : text, warn };
}

/** Reads the settings, slot and spend from the Hermes folder. */
export function inspectorAuthFromHome(home: string, now: Date = new Date()): AuthChoice {
  const settings = readApiSettings(home);
  if (!settings.enabled) return { use: "login", line: null };
  let slotText: string | null = null;
  try {
    slotText = fs.readFileSync(path.join(home, KEY_SLOT_FILE), "utf8");
  } catch {
    slotText = null;
  }
  // If the spend file cannot be written, a call would go uncounted: use the login.
  try {
    fs.mkdirSync(path.join(home, path.dirname(API_SPEND_FILE)), { recursive: true });
    fs.accessSync(path.join(home, path.dirname(API_SPEND_FILE)), fs.constants.W_OK);
  } catch {
    return { use: "login", line: "Inspector API credits: the spend file cannot be written, so calls would not be counted: using the login.", reason: "spend file problem" };
  }
  const spend = readSpend(home);
  let slotMtimeMs: number | null = null;
  try {
    slotMtimeMs = fs.statSync(path.join(home, KEY_SLOT_FILE)).mtimeMs;
  } catch {
    slotMtimeMs = null;
  }
  return chooseInspectorAuth({ settings, slotText, spend: spend.rows, spendDamaged: spend.damaged, keyState: readKeyState(home), slotMtimeMs, now });
}

/** Writes the chooser's line (only ever a reason for using the login) to `rick-inspections/api-credits.log` when it differs from the last one, so a switch to the login or a warning leaves a trace. */
export function noteAuthLine(home: string, line: string | null, now: Date = new Date()): void {
  if (!line) return;
  try {
    const file = path.join(home, "rick-inspections", "api-credits.log");
    const last = fs.existsSync(file) ? fs.readFileSync(file, "utf8").trimEnd().split("\n").pop() ?? "" : "";
    if (last.slice(25) === line) return;
    fs.appendFileSync(file, `${now.toISOString()} ${line}\n`);
  } catch {
    /* a missing trace must never stop an inspection */
  }
}
