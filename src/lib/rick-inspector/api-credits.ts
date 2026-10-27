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

export type ApiSettings = { enabled: boolean; monthlyBudgetUsd: number; warnAtPercent: number; switchBackAtPercent: number; whenBudgetUsed: "login" };
export const DEFAULT_API_SETTINGS: ApiSettings = { enabled: false, monthlyBudgetUsd: 100, warnAtPercent: 70, switchBackAtPercent: 90, whenBudgetUsed: "login" };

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

/** Dollars spent through the key in the calendar month (UTC) of `now`. */
export function monthSpend(rows: SpendRow[], now: Date): { usd: number; calls: number } {
  const month = now.toISOString().slice(0, 7);
  const mine = rows.filter((r) => r.at.slice(0, 7) === month);
  return { usd: mine.reduce((s, r) => s + r.costUsd, 0), calls: mine.length };
}

/** A call that was killed on the time limit never reports its cost: count the month's average call (one dollar when there is none yet), so the budget is not under-counted. */
export function estimateUnfinishedCost(rows: SpendRow[], now: Date): number {
  const month = now.toISOString().slice(0, 7);
  const mine = rows.filter((r) => r.at.slice(0, 7) === month);
  return mine.length ? mine.reduce((s, r) => s + r.costUsd, 0) / mine.length : 1;
}

export type AuthChoice = { use: "api"; key: string; line: string; warn: boolean } | { use: "login"; line: string | null };

/** Pure: which way the next inspection signs in. Never throws; any doubt means the login, as before this feature existed. */
export function chooseInspectorAuth(opts: { settings: ApiSettings; slotText: string | null; spend: SpendRow[]; spendDamaged?: boolean; now: Date }): AuthChoice {
  const { settings } = opts;
  if (!settings.enabled) return { use: "login", line: null };
  const slot = parseKeySlot(opts.slotText ?? "");
  if (slot.state !== "set" || !slot.key) {
    return { use: "login", line: `Inspector API credits are switched on but the key slot is ${slot.state === "malformed" ? "not a key" : "empty"}: using the login.` };
  }
  // A spend record that cannot be read means the total is unknown: never spend on a total of zero.
  if (opts.spendDamaged) return { use: "login", line: "Inspector API credits: the spend file is damaged, so the total is unknown: using the login." };
  const { usd, calls } = monthSpend(opts.spend, opts.now);
  const pct = (usd / settings.monthlyBudgetUsd) * 100;
  const text = `Inspector on API credits: $${usd.toFixed(2)} of $${settings.monthlyBudgetUsd} this month (${calls} calls)`;
  if (pct >= settings.switchBackAtPercent) return { use: "login", line: `${text}. Switch-back point (${settings.switchBackAtPercent}%) reached: using the login until next month.` };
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
    return { use: "login", line: "Inspector API credits: the spend file cannot be written, so calls would not be counted: using the login." };
  }
  const spend = readSpend(home);
  return chooseInspectorAuth({ settings, slotText, spend: spend.rows, spendDamaged: spend.damaged, now });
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
