/**
 * The budget view (Michael, 2026-10-20): DISPLAY ONLY. It shows how much of each plan and pay-as-you-go service is used, with the date of the last reading,
 * and says once per service when it is nearly out or out. Rick never stops, slows or limits anything because of these numbers; Michael upgrades or waits.
 * The services' own limits (OpenAI prepaid, Cursor's $20 on-demand limit, Claude usage credits OFF) are not touched here.
 *
 * Rick cannot read these numbers live, so they are READINGS Michael types (one tap on the phone or the PC): RICK_BUDGET_READINGS.json in the Hermes folder.
 * The older reading files (RICK_CURSOR_SPEND.json, RICK_CLAUDE_MAX.json) still count when they are newer, and a saved reading is also written to them
 * so the Max pace check keeps seeing it. Used by the phone API, the Health page and the doctor's one-alert-per-service step.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

export const NEARLY_PCT = 90;
/** OpenAI prepaid balance at or under this many dollars counts as "nearly out" (a prepaid balance has no percentage unless the loaded amount is known). */
export const OPENAI_LOW_USD = 5;
const ET = "America/New_York";

export function budgetHermesHome(env = process.env) {
  return env.HERMES_HOME || (env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, "hermes") : "/mnt/c/Users/falle/AppData/Local/hermes");
}

export const budgetReadingsPath = (home) => path.join(home, "RICK_BUDGET_READINGS.json");

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8").replace(/^﻿/, ""));
  } catch {
    return null;
  }
}

function writeJson(file, value) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(value, null, 1)}\n`, "utf8");
  renameSync(tmp, file);
}

const num = (v, lo = -Infinity, hi = Infinity) => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const validAt = (v) => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : null);

/** What each service's reading holds, the form fields the phone shows, and where to type it. */
export const SERVICES = {
  cursor: { title: "Cursor Pro+", group: "plan", fields: [{ key: "cursor_models_pct", label: "Cursor Models", unit: "%" }, { key: "other_models_pct", label: "Other Models", unit: "%" }], withTime: true },
  claude: { title: "Claude Max 5x", group: "plan", fields: [{ key: "week_pct", label: "This week", unit: "%" }, { key: "fable_pct", label: "Fable", unit: "%" }], withTime: true },
  ollama: { title: "Ollama Cloud", group: "plan", fields: [{ key: "credits_used_pct", label: "Monthly credits used", unit: "%" }], withTime: false },
  openai: { title: "OpenAI prepaid balance", group: "payg", fields: [{ key: "balance_usd", label: "Balance left", unit: "$" }], withTime: false },
  cursor_ondemand: { title: "Cursor on-demand", group: "payg", fields: [{ key: "used_usd", label: "Used", unit: "$" }], withTime: false },
};

/** The next Friday 8 PM New York time after `now` (the Claude Max weekly reset), as an ISO string. */
export function nextClaudeReset(now) {
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: ET, weekday: "short", hour: "2-digit", hourCycle: "h23", minute: "2-digit" });
  const start = Math.floor(now.getTime() / 60_000) * 60_000 + 60_000;
  for (let t = start; t < start + 8 * 86_400_000; t += 60_000) {
    const p = Object.fromEntries(fmt.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
    if (p.weekday === "Fri" && p.hour === "20" && p.minute === "00") return new Date(t).toISOString();
  }
  return new Date(start + 7 * 86_400_000).toISOString();
}

/** The next monthly renewal (Cursor Pro+) after `now`, from CURSOR_CREDITS.json "renewsOn": a YYYY-MM-DD. Null when unknown. */
export function nextMonthlyReset(renewsOn, now) {
  const d = typeof renewsOn === "string" ? new Date(`${renewsOn}T00:00:00.000Z`) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  for (let i = 0; d.getTime() <= now.getTime() && i < 600; i++) d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString().slice(0, 10);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthDay = (ymd) => `${MONTHS[Number(ymd.slice(5, 7)) - 1]} ${Number(ymd.slice(8, 10))}`;

/** "Oct 18, 5:35 PM" (New York time), or just "Oct 18" when `withTime` is false. */
export function readingLabel(iso, withTime) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: ET, month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  const day = `${p.month} ${p.day}`;
  return withTime ? `${day}, ${p.hour}:${p.minute} ${p.dayPeriod}` : day;
}

/** The typed readings, per service. A newer legacy file (RICK_CURSOR_SPEND.json, RICK_CLAUDE_MAX.json) wins over an older entry in the new file. */
export function readBudgetReadings(home) {
  const own = readJson(budgetReadingsPath(home)) || {};
  const out = {};
  for (const id of Object.keys(SERVICES)) {
    const e = own[id];
    const at = validAt(e?.as_of);
    out[id] = at ? { ...e, as_of: at } : null;
  }
  const cursor = readJson(path.join(home, "RICK_CURSOR_SPEND.json"));
  const cursorAt = validAt(cursor?.as_of);
  if (cursorAt && (!out.cursor || Date.parse(cursorAt) > Date.parse(out.cursor.as_of))) {
    out.cursor = { as_of: cursorAt, cursor_models_pct: num(cursor.pro_plus_pct?.cursor_models, 0, 100), other_models_pct: num(cursor.pro_plus_pct?.other_models, 0, 100) };
  }
  if (cursorAt && (!out.cursor_ondemand || Date.parse(cursorAt) > Date.parse(out.cursor_ondemand.as_of)) && num(cursor.on_demand?.used_usd, 0) !== null) {
    out.cursor_ondemand = { as_of: cursorAt, used_usd: num(cursor.on_demand.used_usd, 0), limit_usd: num(cursor.on_demand.limit_usd, 0) };
  }
  const max = readJson(path.join(home, "RICK_CLAUDE_MAX.json"));
  const maxAt = validAt(max?.as_of);
  if (maxAt && num(max.percent_used, 0, 100) !== null && (!out.claude || Date.parse(maxAt) > Date.parse(out.claude.as_of))) {
    out.claude = { as_of: maxAt, week_pct: num(max.percent_used, 0, 100), fable_pct: out.claude?.fable_pct ?? null };
  }
  return out;
}

/** Research dollars Rick counted from its own jobs in the last 7 days: <hermes>/rick-spend/RESEARCH.jsonl lines {"at": ISO, "usd": n}. Null when nothing has been recorded. */
export function researchSpendThisWeek(home, now) {
  let text = "";
  try {
    text = readFileSync(path.join(home, "rick-spend", "RESEARCH.jsonl"), "utf8");
  } catch {
    return null;
  }
  const since = now.getTime() - 7 * 86_400_000;
  let total = 0;
  let any = false;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const row = JSON.parse(line);
      const at = Date.parse(row.at);
      const usd = num(row.usd, 0);
      if (Number.isFinite(at) && usd !== null) {
        any = true;
        if (at >= since && at <= now.getTime()) total += usd;
      }
    } catch {
      /* a bad line is skipped */
    }
  }
  return any ? Math.round(total * 100) / 100 : null;
}

const usd = (n) => `$${n.toFixed(2).replace(/\.00$/, "")}`;
const pctText = (p) => `${Math.round(p * 10) / 10}%`;
const levelOf = (p) => (p === null ? "unknown" : p >= 100 ? "out" : p >= NEARLY_PCT ? "nearly" : "ok");
const worst = (levels) => (levels.includes("out") ? "out" : levels.includes("nearly") ? "nearly" : levels.every((l) => l === "unknown") ? "unknown" : "ok");

function pctRow(label, p) {
  return { label, kind: "pct", pct: p, text: p === null ? "no reading" : p >= 100 ? `${pctText(p)} used` : pctText(p), level: levelOf(p) };
}

/** Builds the whole view (and each service's one alert line) from the readings. Pure apart from reading the files under `home`. */
export function buildBudgetView(home, now = new Date(), env = process.env) {
  const readings = readBudgetReadings(home);
  const credits = readJson(path.join(home, "CURSOR_CREDITS.json"));
  const cursorReset = nextMonthlyReset(credits?.renewsOn, now);
  const claudeReset = nextClaudeReset(now);
  const services = [];
  const base = (id, extra) => {
    const def = SERVICES[id];
    const r = readings[id];
    return { id, title: def.title, group: def.group, fields: def.fields, reading: r ? { at: r.as_of, label: readingLabel(r.as_of, def.withTime) } : null, canUpdate: true, alert: null, ...extra };
  };
  const alertOf = (level, out, nearly) => (level === "out" ? { level, text: out } : level === "nearly" ? { level, text: nearly } : null);

  {
    const r = readings.cursor;
    const rows = [pctRow("Cursor Models", r?.cursor_models_pct ?? null), pctRow("Other Models", r?.other_models_pct ?? null)];
    const level = worst(rows.map((x) => x.level));
    const hot = rows.find((x) => x.level === level);
    const until = cursorReset ? ` until ${monthDay(cursorReset)}` : "";
    services.push(base("cursor", {
      rows,
      level,
      note: `${cursorReset ? `Resets ${monthDay(cursorReset)}. ` : ""}${level === "out" ? `${hot.label} is used up: upgrade or wait.` : ""}`.trim(),
      alert: alertOf(level, `Cursor: ${hot?.label} is used up. Upgrade or wait${until}.`, `Cursor: ${hot?.label} is nearly used up (${hot ? pctText(hot.pct) : ""}). Upgrade or wait${until}.`),
    }));
  }
  {
    const r = readings.claude;
    const rows = [pctRow("This week", r?.week_pct ?? null), pctRow("Fable", r?.fable_pct ?? null)];
    const level = worst(rows.map((x) => x.level));
    const hot = rows.find((x) => x.level === level);
    services.push(base("claude", {
      rows,
      level,
      note: "Weekly limit resets Friday 8 PM.",
      resetsAt: claudeReset,
      alert: alertOf(level, `Claude Max: ${hot?.label} is used up. It resets Friday 8 PM.`, `Claude Max: ${hot?.label} is nearly used up (${hot ? pctText(hot.pct) : ""}). It resets Friday 8 PM.`),
    }));
  }
  {
    const r = readings.ollama;
    const p = r?.credits_used_pct ?? null;
    const row = pctRow("Monthly credits used", num(p, 0, 100));
    services.push(base("ollama", {
      rows: [row],
      level: row.level,
      note: "Resets on your billing day.",
      alert: alertOf(row.level, "Ollama is out of credits; upgrade or wait.", `Ollama credits are nearly used (${pctText(row.pct ?? 0)}); upgrade or wait.`),
    }));
  }
  {
    const r = readings.openai;
    const bal = num(r?.balance_usd, 0);
    const loaded = num(r?.loaded_usd, 0);
    const level = bal === null ? "unknown" : bal <= 0 ? "out" : bal <= OPENAI_LOW_USD ? "nearly" : "ok";
    services.push(base("openai", {
      rows: [{ label: "Left", kind: "usd", usd: bal, text: bal === null ? "no reading" : usd(bal), pct: bal !== null && loaded ? Math.min(100, Math.round((bal / loaded) * 100)) : null, level }],
      level,
      note: "Your prepaid limit; Rick cannot read this live.",
      alert: alertOf(level, "OpenAI prepaid balance is empty; add credit or wait.", `OpenAI prepaid balance is low (${bal === null ? "" : usd(bal)} left); add credit or wait.`),
    }));
  }
  {
    const r = readings.cursor_ondemand;
    const used = num(r?.used_usd, 0);
    const limit = num(r?.limit_usd, 0) ?? 20;
    const p = used === null ? null : Math.min(100, Math.round((used / limit) * 1000) / 10);
    const level = levelOf(p);
    services.push(base("cursor_ondemand", {
      rows: [{ label: "Used of Cursor limit", kind: "usd", usd: used, text: used === null ? "no reading" : `${usd(used)} of ${usd(limit)}`, pct: p, level }],
      level,
      note: `The ${usd(limit)} limit is set inside Cursor.`,
      alert: alertOf(level, `Cursor on-demand is at its ${usd(limit)} limit. Upgrade or wait.`, `Cursor on-demand is nearly at its ${usd(limit)} limit (${used === null ? "" : usd(used)} used).`),
    }));
  }
  {
    const spent = researchSpendThisWeek(home, now);
    services.push({
      id: "research",
      title: "Research spend this week",
      group: "payg",
      fields: [],
      reading: { live: true, at: now.toISOString(), label: "live" },
      canUpdate: false,
      rows: [{ label: "So far", kind: "usd", usd: spent, text: spent === null ? "not counted yet" : usd(spent), pct: null, level: "ok" }],
      level: "ok",
      note: spent === null ? "Rick does not record research dollars yet." : "Counted by Rick from its own jobs.",
      alert: null,
    });
  }
  const out = services.filter((s) => s.level === "out").length;
  const nearly = services.filter((s) => s.level === "nearly").length;
  return {
    updatedAt: now.toISOString(),
    services,
    outCount: out,
    nearlyCount: nearly,
    pill: out ? `${out} service${out === 1 ? "" : "s"} out` : nearly ? `${nearly} nearly out` : "",
    footer: "Display only: Rick does not stop or limit anything because of these numbers.",
  };
}

/**
 * Pure. One alert per service: said once when it is nearly out and once when it is out, then never again until it has been fine in between.
 * `infra` is the doctor's remembered-alerts map (boolean per key). Returns the rows to write (silent Alerts rows, never a phone push) and the new map.
 */
export function planBudgetAlerts(view, infra = {}) {
  const next = { ...infra };
  const sends = [];
  for (const s of view.services) {
    const nearlyKey = `budget:${s.id}:nearly`;
    const outKey = `budget:${s.id}:out`;
    const level = s.alert?.level ?? null;
    if (!level) {
      // Fine (or unknown) now: forget, so a later run-out is news again, and take the old row off the list.
      if (next[nearlyKey] || next[outKey]) sends.push({ kind: "resolve", id: `budget:${s.id}` });
      delete next[nearlyKey];
      delete next[outKey];
      continue;
    }
    if (level === "nearly") {
      delete next[outKey]; // it dropped back from out: not news
      if (!next[nearlyKey]) {
        next[nearlyKey] = true;
        sends.push({ kind: "budget", key: s.id, title: "Budget", message: s.alert.text });
      }
    } else if (!next[outKey]) {
      next[outKey] = true;
      next[nearlyKey] = true;
      sends.push({ kind: "budget", key: s.id, title: "Budget", message: s.alert.text });
    }
  }
  return { sends, infra: next };
}

/** Saves what Michael typed. `values` holds only the fields of that service; missing ones keep their last value. Returns { ok, error? }. */
export function saveBudgetReading(home, service, values, now = new Date()) {
  const def = SERVICES[service];
  if (!def) return { ok: false, error: "Unknown service." };
  const own = readJson(budgetReadingsPath(home)) || {};
  const prior = readBudgetReadings(home)[service] || {};
  const entry = { ...prior, as_of: now.toISOString() };
  let touched = 0;
  for (const f of def.fields) {
    if (values?.[f.key] === undefined || values?.[f.key] === null || values?.[f.key] === "") continue;
    const v = typeof values[f.key] === "string" ? Number(values[f.key].replace(/[%$,\s]/g, "")) : values[f.key];
    const ok = f.unit === "%" ? num(v, 0, 100) : num(v, 0, 100000);
    if (ok === null) return { ok: false, error: `${f.label} needs a number${f.unit === "%" ? " from 0 to 100" : ""}.` };
    entry[f.key] = ok;
    touched++;
  }
  if (!touched) return { ok: false, error: "Type at least one number." };
  if (service === "openai") entry.loaded_usd = Math.max(num(prior.loaded_usd, 0) ?? 0, entry.balance_usd); // a top-up raises what was loaded
  own[service] = entry;
  try {
    writeJson(budgetReadingsPath(home), own);
  } catch (error) {
    return { ok: false, error: `Could not save the reading (${String(error?.message || error).slice(0, 80)}).` };
  }
  // The older files the rest of Rick still reads keep up, best effort.
  try {
    if (service === "claude" && entry.week_pct != null) writeJson(path.join(home, "RICK_CLAUDE_MAX.json"), { as_of: entry.as_of, percent_used: entry.week_pct, resets_at: nextClaudeReset(now) });
    const cursorFile = path.join(home, "RICK_CURSOR_SPEND.json");
    const old = readJson(cursorFile);
    if (old && (service === "cursor" || service === "cursor_ondemand")) {
      const merged = { ...old, as_of: entry.as_of, source: `Michael, typed on the phone or PC, ${entry.as_of}` };
      if (service === "cursor") merged.pro_plus_pct = { ...(old.pro_plus_pct || {}), cursor_models: entry.cursor_models_pct ?? old.pro_plus_pct?.cursor_models, other_models: entry.other_models_pct ?? old.pro_plus_pct?.other_models };
      else merged.on_demand = { ...(old.on_demand || {}), used_usd: entry.used_usd };
      writeJson(cursorFile, merged);
    }
  } catch {
    /* the new file is the truth for this view */
  }
  return { ok: true };
}
