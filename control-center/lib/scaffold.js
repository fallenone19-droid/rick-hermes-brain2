/**
 * Application scaffolds (Design Intelligence Engine item 4, Michael, 2026-12-29: "application architecture
 * templates"). One tool call turns a field list into a WORKING app on the generated design system: list screen with
 * search, filters, KPI tiles, sortable table that becomes cards on phones, add/edit dialog with validation, detail
 * view, empty state, localStorage persistence, sample data, node tests — in one of three layouts (sidebar shell,
 * top bar, phone with a tab bar), optionally with a Node API (node:http + node:sqlite, JSON REST, API tests).
 *
 * Why: the first two screens Muse writes from scratch are where the raw colours, the redefined classes and the
 * wrapped phone numbers come from. Starting from a scaffold that already passes the lint, the model only adapts
 * copy, fields and behaviour — which is what it is good at. Deterministic, no dependencies.
 *
 * Fields: "name" | "status:open|scheduled|done" (enum) | "when:date" | "price:money" | "phone:phone" | "email:email"
 * | "notes:text". The first field is the row's title. The first enum is the filter and the status pill; a money
 * field makes a sum KPI; a date field makes a "this week" KPI.
 *
 * KPIs (Michael, 2026-12-29, "make him adapt the scaffold"): `kpis: [{label, rule}]` (up to 4) names the numbers at
 * the top for the domain instead of the generic defaults. Rules the generator knows: "count", "count where
 * <field>=<value>", "sum <field>" (money or number), "average <field>", "count this week <field>", "count today
 * <field>". Dates are read as local days. A rule that is not understood is skipped and said so in the tool output.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { writeDesignSystem } from "./design-system.js";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
/** Text that is written into generated JS strings, comments and HTML: no tags, quotes, backslashes, backticks, comment closers or line breaks. */
const safeText = (s) => String(s == null ? "" : s).replace(/<[^>]*>/g, " ").replace(/[<>&"'`\\$]/g, "").replace(/\*\//g, "").replace(/\s+/g, " ").trim();
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "app";
const camel = (s) => slug(s).replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
const title = (s) => String(s).replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
const plural = (s) => (/s$/.test(s) ? s : /y$/.test(s) ? `${s.slice(0, -1)}ies` : `${s}s`);

/** date or datetime */
const isDate = (f) => f.type === "date" || f.type === "datetime";
/** The enum that says where a row stands (status, stage…), else the first enum: it gets the filter, the pill colours and a column that never hides. */
export function statusField(fields) { return fields.find((f) => f.type === "enum" && /status|stage|state/i.test(f.key)) || fields.find((f) => f.type === "enum"); }
/**
 * Which columns hide under 1280px (class "lo"), so the table never needs a sideways scroll on a laptop (the phone cards show every
 * field): the title, the status, the first date and the first money column always stay, then the next columns in order up to five; the rest go.
 */
export function lowPriority(fields) {
  const keep = new Set([0]);
  const enumI = fields.indexOf(statusField(fields)); if (enumI >= 0) keep.add(enumI);
  const dateI = fields.findIndex(isDate); if (dateI >= 0) keep.add(dateI); // the date stays too (Inspector 01-01: a laptop showed neither date nor status)
  const moneyI = fields.findIndex((f) => f.type === "money" || f.type === "number"); if (moneyI >= 0) keep.add(moneyI);
  for (let i = 1; i < fields.length && keep.size < 5; i++) keep.add(i);
  return fields.map((f, i) => !keep.has(i));
}

/** "status:open|scheduled|done" -> { key, label, type, options } */
export function parseField(spec) {
  const s0 = String(spec || "").trim();
  const req = /!/.test(s0.split("|")[0]); // "owner!" or "when!:datetime": must be filled
  const s = s0.replace(/!\s*(?=:|$)/g, "").replace(/^([^|]*?)!/, "$1");
  if (!s) return null;
  const [rawName0, rawType0 = ""] = s.split(":");
  const rawType = /^\s*(date-?time|datetime-local|time)\s*$/i.test(rawType0) ? "datetime" : rawType0;
  const rawName = safeText(rawName0).replace(/([a-z0-9])([A-Z])/g, "$1 $2"); // "lastContact" -> "last Contact": key lastContact, label "Last Contact"
  let key = camel(rawName);
  if (!key) return null;
  if (/^\d/.test(key)) key = `n${key}`; // a key is a JS property and an html id: never start with a digit
  if (key === "id") key = "idNumber"; // every row already has its own numeric id
  const label = title(rawName);
  let type = "text", options = [];
  if (rawType.includes("|")) { options = [...new Set(rawType.split("|").map((o) => safeText(o)).filter(Boolean))]; if (options.length) type = "enum"; }
  else if (/^(date|datetime|money|phone|email|text|number|textarea)$/.test(rawType.trim())) type = rawType.trim() === "textarea" ? "text" : rawType.trim();
  else if (/date|when|due|scheduled/i.test(key) && !rawType) type = "date";
  else if (/price|amount|total|revenue|cost|fee/i.test(key) && !rawType) type = "money";
  else if (/phone/i.test(key) && !rawType) type = "phone";
  else if (/email/i.test(key) && !rawType) type = "email";
  return { key, label, type, options, ...(req ? { req: true } : {}) };
}

export const KPI_RULES = "count | count where <field>=<value> | sum <field> | average <field> | count this week <field> | count today <field>; any of them can end in: where <field>=<value>|<value>";

/** The field a rule names, by key, label or raw name; null when there is none. */
function fieldNamed(fields, raw) {
  const n = String(raw || "").trim().toLowerCase().replace(/^the /, "");
  if (!n) return null;
  return fields.find((f) => f.key.toLowerCase() === n || f.label.toLowerCase() === n || f.key === camel(n) || slug(f.label) === slug(n)) || null;
}

/**
 * One KPI spec {label, rule} -> { key, label, kind, field, value, fmt } or { error } (never throws).
 * kind: count | where | sum | average | week | today. fmt: number | money | number1 (one decimal).
 */
export function parseKpi(spec, fields) {
  // "sum price where status=paid", "count today when where status=scheduled|in-progress": the part after "where" narrows any rule
  const w = /^(?!count(?: all| rows| items)? where )(.+?) where (.+?)\s*(?:=|==| is | equals )\s*(.+)$/i.exec(String(spec?.rule ?? "").trim().replace(/\s+/g, " "));
  if (w && !/=/.test(w[1])) {
    const k = parseKpi({ label: spec?.label, rule: w[1] }, fields);
    if (k.error) return k;
    const only = parseKpi({ label: spec?.label, rule: `count where ${w[2]}=${w[3]}` }, fields);
    return only.error ? only : { ...k, where: { field: only.field, values: only.values || [only.value] } };
  }
  const label = safeText(spec?.label).slice(0, 32);
  const ruleRaw = String(spec?.rule ?? "").trim().replace(/\s+/g, " ");
  const rule = ruleRaw.toLowerCase();
  if (!label) return { error: `a KPI needs a label (rule "${rule}")` };
  let key = camel(label) || "kpi";
  if (/^\d/.test(key)) key = `n${key}`; // a key is a JS property and an html id: never start with a digit
  const bad = (why) => ({ error: `KPI "${label}" skipped: ${why} (rules: ${KPI_RULES})` });
  let m;
  if (/^count( all| rows| items)?$/.test(rule) || rule === "") return { key, label, kind: "count", field: null, value: null, fmt: "number" };
  if ((m = /^(?:count |number of )?(?:where |with )?(.+?)\s*(?:=|==| is | equals )\s*(.+)$/i.exec(ruleRaw))) {
    const f = fieldNamed(fields, m[1]);
    if (!f) return bad(`no field called "${m[1].trim()}"`);
    let value = safeText(m[2]).replace(/^["']|["']$/g, ""); // the value keeps its case (text fields compare as written)
    if (f.type === "enum") {
      const values = [];
      for (const v of value.split(/\s*\|\s*|\s+or\s+/i).filter(Boolean)) { const opt = f.options.find((o) => o.toLowerCase() === v.toLowerCase()); if (!opt) return bad(`"${v}" is not one of ${f.key}'s options (${f.options.join("|")})`); values.push(opt); }
      if (values.length > 1) return { key, label, kind: "where", field: f.key, value: values.join("|"), values, fmt: "number" };
      value = values[0] ?? value;
    }
    return { key, label, kind: "where", field: f.key, value, fmt: "number" };
  }
  if ((m = /^(?:average|avg|mean)(?: of)? (.+)$/.exec(rule)) || (m = /^(?!(?:average|avg|mean|sum|total|count|median|max|min)\b)(.+?) (?:average|avg|mean)$/.exec(rule))) {
    const f = fieldNamed(fields, m[1]);
    if (!f) return bad(`no field called "${m[1].trim()}"`);
    if (f.type !== "money" && f.type !== "number") return bad(`${f.key} is ${f.type}, not money or a number`);
    return { key, label, kind: "average", field: f.key, value: null, fmt: f.type === "money" ? "money" : "number1" };
  }
  if ((m = /^(?:sum|total)(?: of)? (.+)$/.exec(rule)) || (m = /^(?!(?:average|avg|mean|sum|total|count|median|max|min)\b)(.+?) (?:sum|total)$/.exec(rule))) {
    const f = fieldNamed(fields, m[1]);
    if (!f) return bad(`no field called "${m[1].trim()}"`);
    if (f.type !== "money" && f.type !== "number") return bad(`${f.key} is ${f.type}, not money or a number`);
    return { key, label, kind: "sum", field: f.key, value: null, fmt: f.type === "money" ? "money" : "number" };
  }
  if ((m = /^(?:count |number of )?(?:this week|week) (?:of |in |for )?(.+)$/.exec(rule)) || (m = /^(?:count |number of )?(.+?) (?:this week|in this week)$/.exec(rule))) {
    const f = fieldNamed(fields, m[1]);
    if (!f) return bad(`no field called "${m[1].trim()}"`);
    if (!isDate(f)) return bad(`${f.key} is ${f.type}, not a date`);
    return { key, label, kind: "week", field: f.key, value: null, fmt: "number" };
  }
  if ((m = /^(?:count |number of )?today (?:of |in |for )?(.+)$/.exec(rule)) || (m = /^(?:count |number of )?(.+?) today$/.exec(rule))) {
    const f = fieldNamed(fields, m[1]);
    if (!f) return bad(`no field called "${m[1].trim()}"`);
    if (!isDate(f)) return bad(`${f.key} is ${f.type}, not a date`);
    return { key, label, kind: "today", field: f.key, value: null, fmt: "number" };
  }
  if (/^(count |number of )?(this week|today)$/.test(rule)) {
    const f = fields.find(isDate);
    if (!f) return bad("there is no date field");
    return { key, label, kind: /today/.test(rule) ? "today" : "week", field: f.key, value: null, fmt: "number" };
  }
  return bad(`rule "${rule}" not understood`);
}

/** The generic defaults (what the scaffold showed before kpis existed): count, first enum option, this week, money total. */
export function defaultKpis(fields, entities) {
  const enumF = statusField(fields);
  const moneyF = fields.find((f) => f.type === "money");
  const dateF = fields.find(isDate);
  return [
    { key: "count", label: title(entities), kind: "count", field: null, value: null, fmt: "number" },
    enumF ? { key: "first", label: title(enumF.options[0]), kind: "where", field: enumF.key, value: enumF.options[0], fmt: "number" } : null,
    dateF ? { key: "week", label: "This week", kind: "week", field: dateF.key, value: null, fmt: "number" } : null,
    moneyF ? { key: "sum", label: `${moneyF.label} total`, kind: "sum", field: moneyF.key, value: null, fmt: "money" } : null,
  ].filter(Boolean).slice(0, 4);
}

/** The KPIs for the input: the given ones that parse (keys made unique), else the defaults. { kpis, skipped, custom } */
export function resolveKpis(input, fields, entities) {
  const raw = Array.isArray(input) ? input : [];
  const kpis = [], skipped = [], used = new Set();
  for (const spec of raw.slice(0, 4)) {
    const k = parseKpi(spec, fields);
    if (k.error) { skipped.push(k.error); continue; }
    let key = k.key, n = 2;
    while (used.has(key) || key === "constructor") key = `${k.key}${n++}`;
    used.add(key);
    kpis.push({ ...k, key });
  }
  if (raw.length > 4) skipped.push(`only the first 4 KPIs were read (${raw.length} given)`);
  if (!kpis.length) return { kpis: defaultKpis(fields, entities), skipped, custom: false };
  return { kpis, skipped, custom: true };
}

/**
 * The second, linked list (Michael, 2027-01-01: "customers and their jobs" took 40 minutes by hand and broke the form twice).
 * parent: { entity: "customer", fields: ["name", "phone", …] } — every row then belongs to one of them. null when none was asked for.
 */
export function resolveParent(raw, childEntity) {
  let p = raw;
  if (typeof p === "string") { try { p = /^\s*\{/.test(p) ? JSON.parse(p) : { entity: p }; } catch { return null; } }
  if (!p || typeof p !== "object" || Array.isArray(p)) return null;
  const entity = String(p.entity || "").replace(/[^a-zA-Z ]/g, "").trim().toLowerCase().slice(0, 30);
  if (!entity || entity === childEntity || plural(entity) === childEntity || entity === plural(childEntity)) return null;
  let fields = (Array.isArray(p.fields) ? p.fields : String(p.fields || "").split(",")).map(parseField).filter(Boolean);
  { const seen = new Set(); fields = fields.filter((f) => !seen.has(f.key) && seen.add(f.key)); }
  if (!fields.length) fields = ["name", "phone:phone", "email:email", "address"].map(parseField);
  if (fields[0].type !== "text") fields.unshift(parseField("name"));
  fields = fields.slice(0, 6);
  fields[0].req = true;
  const key = camel(entity), entities = plural(entity);
  return { entity, entities, key, idKey: `${key}Id`, many: camel(entities), path: slug(entities) === "items" ? "item-list" : slug(entities), fields, lo: lowPriority(fields) };
}
/** The row's own fields with the link in them: "customer" becomes a pick from the customers; an address, phone or email the customer has is shown from there, never typed twice. */
function linkFields(fields, parent) {
  const link = { key: parent.key, label: title(parent.entity), type: "link", options: [], idKey: parent.idKey, req: true };
  const isLink = (f) => [parent.key, `${parent.key}Name`, parent.idKey].includes(f.key);
  const at = fields.findIndex(isLink);
  const rest = fields.filter((f) => !isLink(f)).map((f) => (/^(address|phone|email)/i.test(f.key) && parent.fields.slice(1).some((q) => q.key === f.key) ? { key: f.key, label: f.label, type: f.type, options: f.options, via: parent.key } : f));
  rest.splice(at >= 0 ? Math.min(at, rest.length) : rest[0]?.type === "text" && !rest[0].via ? 1 : 0, 0, link);
  return rest.slice(0, 8);
}
/** What a row stores: the link's id instead of its name, and nothing that belongs to the linked row. */
const storedKeys = (fields) => fields.filter((f) => !f.via).map((f) => (f.type === "link" ? f.idKey : f.key));

export function resolveScaffold(input = {}) {
  const name = safeText(input.name || "App").slice(0, 40) || "App";
  const entity = String(input.entity || "item").replace(/[^a-zA-Z ]/g, "").trim().toLowerCase().slice(0, 30) || "item";
  let fields = (Array.isArray(input.fields) ? input.fields : String(input.fields || "").split(",")).map(parseField).filter(Boolean);
  { const seen = new Set(); fields = fields.filter((f) => !seen.has(f.key) && seen.add(f.key)); } // "Last Contact" and "lastContact" are one field
  if (!fields.length) fields = [parseField("name"), parseField("status:active|paused|done"), parseField("when:date"), parseField("amount:money")];
  const parent = resolveParent(input.parent, entity);
  if (parent) fields = linkFields(fields, parent);
  if (fields[0].type !== "text" && fields[0].type !== "link") fields.unshift(fields.some((f) => f.key === "name") ? parseField("title") : parseField("name"));
  fields = fields.slice(0, 8);
  // something booked at a time of day needs the time (Inspector 01-01: "cannot book Bella at 9:00 and Rocky at 11:00"), also when the model asked for a plain date
  if (/appointment|booking|reservation|meeting|session|lesson|class|consultation/.test(entity) && !fields.some((f) => f.type === "datetime")) {
    const when = fields.find((f) => f.type === "date" && /when|date|time|start|slot|schedul|appoint|book/i.test(f.key) && !/birth|created|updated|due|last|end/i.test(f.key));
    if (when) when.type = "datetime";
  }
  fields[0].req = true;
  for (const f of fields) if (f.type === "datetime" && !PAST_DATE.test(f.key)) f.req = true; // a booking without a time is not a booking
  const layout = ["sidebar", "topbar", "phone"].includes(input.layout) ? input.layout : "sidebar";
  const api = input.api === true || input.api === "true";
  const entities = plural(entity);
  const k = resolveKpis(input.kpis, fields, entities);
  return { name, entity, entities, fields, parent, lo: lowPriority(fields), layout, api, slug: slug(name), kpis: k.kpis, kpisSkipped: k.skipped, kpisCustom: k.custom };
}

/**
 * Status colours that mean something (Inspector 12-30: "lead→green, active→amber, churned→blue contradict their meaning"):
 * good words are green (ok), in-between words amber (warn), bad words red (bad); anything else cycles the neutral colours.
 */
const PILL_GOOD = /^(active|paid|done|complete|completed|won|delivered|approved|shipped|resolved|confirmed|healthy|available|in.?stock|published|accepted|passed|ok|good|live)$/i;
const PILL_MID = /^(lead|pending|new|trial|due|in.?progress|scheduled|waiting|review|in.?review|draft|partial|low|hold|on.?hold|planned|quoted|contacted|warm)$/i;
const PILL_BAD = /^(churned|lost|cancelled|canceled|overdue|failed|rejected|closed|inactive|expired|blocked|out.?of.?stock|late|urgent|critical|high|error|unpaid|returned|dead|cold)$/i;
const PILL_FINISHED = /^(paid|done|complete|completed|won|delivered|shipped|resolved)$/i; // the work is over: when one of these is an option it alone is green
export function pillMap(options) {
  const neutral = ["info", "accent", "plain"]; let n = 0; const out = {};
  const finished = options.some((o) => PILL_FINISHED.test(o)); // then "active", "confirmed"… are still running and must not look finished
  for (const o of options) out[o] = PILL_GOOD.test(o) && (!finished || PILL_FINISHED.test(o)) ? "ok" : PILL_MID.test(o) ? "warn" : PILL_BAD.test(o) ? "bad" : neutral[n++ % neutral.length];
  return out;
}
/** Statuses of rows that did not happen: they never count in a money, today or this-week tile (Inspector 01-01: "$630 when only $225 is booked"). */
const DROPPED = /^(cancell?ed|no.?show|void|voided|rejected|declined|lost|churned|refunded)$/i;
export function droppedOptions(fields) { const f = statusField(fields); return f ? f.options.filter((o) => DROPPED.test(o)) : []; }
/** Does this KPI leave the dropped rows out? Not a plain count, not one with its own where on the status, not a date in the past (last contact). */
function skipsDropped(k, c) { return !!droppedOptions(c.fields).length && ["sum", "average", "week", "today"].includes(k.kind) && k.where?.field !== statusField(c.fields).key && !PAST_DATE.test(k.field || ""); }
const PAST_DATE = /last|since|created|joined|birth|contacted/i;

/** One KPI in words, for the tool output and the README: `Open orders (count where status=open)`. */
export function describeKpi(k) {
  const rule = k.kind === "count" ? "count" : k.kind === "where" ? `count where ${k.field}=${k.value}` : k.kind === "sum" ? `sum ${k.field}` : k.kind === "average" ? `average ${k.field}` : k.kind === "week" ? `count this week ${k.field}` : `count today ${k.field}`;
  return `${k.label} (${rule}${k.where ? ` where ${k.where.field}=${k.where.values.join("|")}` : ""})`;
}

/** The JS expression (inside kpis(items, now)) that computes one KPI; ws/we/ds/de are the week and day bounds, live the rows that were not cancelled. */
function kpiExpr(k, c) {
  const F = JSON.stringify(k.field);
  const base = skipsDropped(k, c) ? "live" : "items";
  const src = k.where ? `${base}.filter(function (it) { return ${JSON.stringify(k.where.values)}.indexOf(String(it[${JSON.stringify(k.where.field)}])) >= 0; })` : base;
  switch (k.kind) {
    case "count": return `${src}.length`;
    case "where": return k.values ? `${src}.filter(function (it) { return ${JSON.stringify(k.values)}.indexOf(String(it[${F}])) >= 0; }).length` : `${src}.filter(function (it) { return String(it[${F}]) === ${JSON.stringify(String(k.value))}; }).length`;
    case "sum": return `${src}.reduce(function (s, it) { return s + (Number(it[${F}]) || 0); }, 0)`;
    case "average": return `average(${src}, ${F})`;
    case "week": return `${src}.filter(function (it) { var d = parseDay(it[${F}]); return d && d >= ws && d < we; }).length`;
    case "today": return `${src}.filter(function (it) { var d = parseDay(it[${F}]); return d && d >= ds && d < de; }).length`;
    default: return "0";
  }
}

const SAMPLE = {
  names: ["Sarah Mitchell", "James Carter", "Priya Nair", "Tom Alvarez", "Emily Chen", "Marcus Lee", "Hannah Brooks", "Diego Ramos", "Aisha Khan", "Noah Williams", "Olivia Park", "Liam Foster"],
  streets: ["14 Maple Drive", "88 Oak Avenue", "5 Riverbend Lane", "231 Cedar Street", "47 Birchwood Court", "9 Hilltop Road", "120 Lakeview Terrace", "66 Orchard Way", "3 Willow Close", "18 Harbor Street", "402 Pine Ridge", "77 Sunset Boulevard"],
  words: ["Annual service", "No heat upstairs", "Filter replacement", "Thermostat fault", "Noisy unit", "Leak under unit", "New install quote", "Duct cleaning", "Refrigerant check", "Blower motor", "Smart thermostat", "Seasonal tune-up"],
  people: ["Alex", "Jordan", "Sam", "Taylor", "Morgan", "Casey"],
};
const SAMPLE_PARENTS = 6;
const SAMPLE_DAY = "2026-12-30"; // "today" in the sample data; the app moves the dates along with the real day
/** Deterministic sample rows for the fields. */
export function sampleRows(fields, n = 10) {
  const rows = [];
  const linked = fields.some((f) => f.type === "link"), st = statusField(fields), dateF = fields.find(isDate);
  for (let i = 0; i < n; i++) {
    const row = { id: i + 1 };
    fields.forEach((f, j) => {
      if (f.via) return;
      if (f.type === "link") row[f.idKey] = ((i * 5) % SAMPLE_PARENTS) + 1;
      else if (f.type === "enum") row[f.key] = f.options[(i + j) % f.options.length];
      else if (f.type === "datetime") { const d = new Date(Date.UTC(2026, 11, 28 + Math.floor((i + j) / 2))); row[f.key] = `${d.toISOString().slice(0, 10)}T${["09:00", "10:30", "13:00", "14:30", "16:00"][i % 5]}`; } // about two a day, at different times
      else if (f.type === "date" && PAST_DATE.test(f.key)) { const d = new Date(Date.UTC(2026, 11, 30 - ((i * 4 + j) % 37))); row[f.key] = d.toISOString().slice(0, 10); } // a last contact is never in the future
      else if (f.type === "date") { const d = new Date(Date.UTC(2026, 11, 28 + ((i * 3 + j) % 14))); row[f.key] = d.toISOString().slice(0, 10); }
      else if (f.type === "money") row[f.key] = [120, 240, 95, 310, 180, 450, 75, 220, 160, 390, 130, 275][(i + j) % 12];
      else if (f.type === "number") row[f.key] = ((i * 7 + j * 3) % 40) + 1;
      else if (f.type === "phone") row[f.key] = `(555) 01${i}-${String(2200 + i * 37 + j).slice(-4)}`;
      else if (f.type === "email") row[f.key] = `${SAMPLE.names[i % 12].split(" ")[0].toLowerCase()}@example.com`;
      else if (j === 0 && !linked) row[f.key] = /address|street/i.test(f.key) ? SAMPLE.streets[i % 12] : SAMPLE.names[i % 12];
      else if (/address|street|location/i.test(f.key)) row[f.key] = SAMPLE.streets[(i + 1) % 12];
      else if (/tech|assignee|owner|agent|rep|person|staff/i.test(f.key)) row[f.key] = SAMPLE.people[(i + j) % 6];
      else row[f.key] = SAMPLE.words[(i + j) % 12];
    });
    // finished work lies in the past
    if (st && dateF && PILL_FINISHED.test(row[st.key]) && String(row[dateF.key]).slice(0, 10) > SAMPLE_DAY) { const d = new Date(`${row[dateF.key].slice(0, 10)}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 14); row[dateF.key] = d.toISOString().slice(0, 10) + row[dateF.key].slice(10); }
    rows.push(row);
  }
  return rows;
}

/* ------------------------------------------------------------------ files */
function indexHtml(c) {
  const enumF = statusField(c.fields);
  const kpis = c.kpis.map((k) => `<div class="kpi"><div class="label">${esc(k.label)}</div><div class="value" id="kpi_${k.key}">${k.fmt === "money" ? "$0" : "0"}</div></div>`).join("\n        ");
  // only places that exist: the list and the add dialog (12-30: placeholder items went nowhere and overflowed the phone top bar)
  const P = c.parent;
  const navP = P ? `<a href="#/${P.path}" data-nav="parents">${esc(title(P.entities))}</a>` : "";
  const nav = `<div class="nav"><a class="on" href="#/"${P ? ' data-nav="list"' : ""}>${esc(title(c.entities))}</a>${navP}<a href="#/" id="navNew" class="wide-only">New ${esc(c.entity)}</a></div>`;
  const brand = `<div class="brand"><i></i>${esc(c.name)}</div>`;
  const search = `<input class="input" id="q" type="search" placeholder="Search ${esc(c.entities)}…" aria-label="Search ${esc(c.entities)}">`;
  const filter = enumF ? `<div class="seg" id="filter" role="tablist" aria-label="${esc(enumF.label)}"><button class="on" data-v="">All</button>${enumF.options.map((o) => `<button data-v="${esc(o)}">${esc(title(o))}</button>`).join("")}</div>` : "";
  const addBtn = `<button class="btn primary" id="addBtn">+ New ${esc(c.entity)}</button>`;
  const head = c.layout === "sidebar"
    ? `<div class="shell">
  <nav class="side">${brand}${nav}</nav>
  <header class="top">${search}<span class="row" style="margin-left:auto">${addBtn}</span></header>
  <main class="content" id="main">`
    : `<header class="topbar">${brand}<span class="row">${addBtn}</span></header>
  <main class="page${c.layout === "phone" ? " has-tabs" : ""}" id="main">${P && c.layout === "topbar" ? `
    <div class="nav app-nav"><a class="on" href="#/" data-nav="list">${esc(title(c.entities))}</a>${navP}</div>` : ""}`;
  const tail = c.layout === "sidebar" ? `  </main>\n</div>` : `  </main>${c.layout === "phone" ? `\n<nav class="tabs"><a class="on" href="#/"${P ? ' data-nav="list"' : ""}><i>☰</i>${esc(title(c.entities))}</a>${P ? `<a href="#/${P.path}" data-nav="parents"><i>👥</i>${esc(title(P.entities))}</a>` : ""}<a href="#/" id="navNew"><i>＋</i>New</a></nav>` : ""}`;
  const formOf = (fields, prefix) => fields.filter((f) => !f.via).map((f) => {
    const id = `${prefix}${f.key}`;
    const req = f.req ? " required" : "";
    const input = f.type === "link" ? `<div class="pick"><select id="${id}" name="${f.idKey}"${req}></select><button class="btn" type="button" id="pickNew">+ New</button></div>`
      : f.type === "enum" ? `<select id="${id}" name="${f.key}">${f.options.map((o) => `<option value="${esc(o)}">${esc(title(o))}</option>`).join("")}</select>`
      : isDate(f) ? `<input id="${id}" name="${f.key}" type="${f.type === "datetime" ? "datetime-local" : "date"}"${req}>`
      : f.type === "money" || f.type === "number" ? `<input id="${id}" name="${f.key}" type="number" min="0" step="${f.type === "money" ? "0.01" : "1"}" inputmode="decimal"${req}>`
      : f.type === "phone" ? `<input id="${id}" name="${f.key}" type="tel" autocomplete="tel"${req}>`
      : f.type === "email" ? `<input id="${id}" name="${f.key}" type="email" autocomplete="email"${req}>`
      : /notes|description|issue|comment/i.test(f.key) ? `<textarea id="${id}" name="${f.key}"></textarea>`
      : `<input id="${id}" name="${f.key}" type="text"${req}>`;
    return `<div class="field"><label for="${id}">${esc(f.label)}${f.req ? ' <span class="req">(required)</span>' : ""}</label>${input}<p class="help" data-help></p></div>`;
  }).join("\n    ");
  const headRow = (fields, lo, extra = "") => fields.map((f, i) => { const cls = [f.type === "money" || f.type === "number" ? "num" : "", lo[i] ? "lo" : ""].filter(Boolean).join(" "); return `<th${cls ? ` class="${cls}"` : ""} data-sort="${f.key}">${esc(f.label)}</th>`; }).join("") + extra;
  const moneyF = c.fields.find((f) => f.type === "money");
  const parentViews = P ? `
    <section id="parentList" hidden>
      <div class="page-head"><div><h1>${esc(title(P.entities))}</h1><div class="sub" id="parentSub"></div></div><div class="row">${c.layout === "sidebar" ? "" : `<input class="input" id="pq" type="search" placeholder="Search ${esc(P.entities)}…" aria-label="Search ${esc(P.entities)}">`}<button class="btn" id="addParentBtn">+ New ${esc(P.entity)}</button></div></div>
      <div class="tbl-wrap" id="parentWrap">
        <table class="tbl" id="parentTable"><thead><tr>${headRow(P.fields, P.lo, `<th class="num" data-sort="_open">Open ${esc(c.entities)}</th>${moneyF ? `<th class="num" data-sort="_total">${esc(moneyF.label)} total</th>` : ""}`)}<th class="actions">Actions</th></tr></thead><tbody id="parentRows"></tbody></table>
      </div>
      <div class="card" id="parentEmpty" hidden><div class="empty"><div class="ico">👥</div><h3 id="parentEmptyTitle">No ${esc(P.entities)} yet</h3><p>Add a ${esc(P.entity)}, then add their ${esc(c.entities)}.</p></div></div>
    </section>
    <section id="parentDetail" hidden>
      <div class="page-head"><div><a class="btn ghost" href="#/${P.path}">← ${esc(title(P.entities))}</a><h1 id="parentTitle" style="margin-top:var(--s2)"></h1><div class="sub" id="parentDetailSub"></div></div><div class="row"><button class="btn" id="parentAddRow">+ New ${esc(c.entity)}</button><button class="btn" id="parentEdit">Edit</button><button class="btn danger" id="parentDelete">Delete</button></div></div>
      <div class="card"><dl class="props" id="parentProps"></dl></div>
      <h2 class="linked-head">${esc(title(c.entities))}</h2>
      <div class="tbl-wrap"><table class="tbl" id="linkedTable"><thead id="linkedHead"></thead><tbody id="linkedRows"></tbody></table></div>
    </section>` : "";
  const parentDialog = P ? `
<dialog class="dlg" id="parentDlg">
  <form class="form" id="parentForm" method="dialog" novalidate>
    <h2 id="parentDlgTitle">New ${esc(P.entity)}</h2>
    ${formOf(P.fields, "p_")}
    <div class="actions"><button class="btn" type="button" id="parentCancel">Cancel</button><button class="btn primary" type="submit">Save</button></div>
  </form>
</dialog>` : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(c.name)} — ${esc(title(c.entities))}</title>
<link rel="stylesheet" href="design/tokens.css">
<link rel="stylesheet" href="design/components.css">
<link rel="stylesheet" href="styles.css">
</head>
<body>
${head}
    <section id="listView">
      <div class="page-head"><div><h1>${esc(title(c.entities))}</h1><div class="sub" id="subline">Loading…</div></div>${c.layout === "sidebar" ? "" : `<div class="row">${search}</div>`}</div>
      <div class="kpis">
        ${kpis}
      </div>
      <div class="toolbar">${filter}<span class="count" id="count"></span></div>
      <div class="tbl-wrap" id="tableWrap">
        <table class="tbl" id="table"><thead><tr>${headRow(c.fields, c.lo)}<th class="actions">Actions</th></tr></thead><tbody id="rows"></tbody></table>
      </div>
      <div class="card" id="emptyState" hidden><div class="empty"><div class="ico">📂</div><h3 id="emptyTitle">No ${esc(c.entities)} yet</h3><p id="emptyText">Add your first ${esc(c.entity)} and it will show up here.</p><button class="btn primary" id="emptyAdd">+ New ${esc(c.entity)}</button></div></div>
    </section>
    <section id="detailView" hidden>
      <div class="page-head"><div><a class="btn ghost" href="#/" id="backBtn">← Back</a><h1 id="detailTitle" style="margin-top:var(--s2)"></h1><div class="sub" id="detailSub"></div></div><div class="row"><button class="btn primary" id="actionBtn" hidden>Action</button><button class="btn" id="editBtn">Edit</button><button class="btn danger" id="deleteBtn">Delete</button></div></div>
      <div class="card"><dl class="props" id="detailProps"></dl></div>
    </section>${parentViews}
${tail}
<dialog class="dlg" id="dlg">
  <form class="form" id="form" method="dialog" novalidate>
    <h2 id="dlgTitle">New ${esc(c.entity)}</h2>
    ${formOf(c.fields, "f_")}
    <div class="actions"><button class="btn" type="button" id="cancelBtn">Cancel</button><button class="btn primary" type="submit">Save</button></div>
  </form>
</dialog>${parentDialog}
<div class="toast" id="toast" hidden><span id="toastText"></span><button class="btn" id="toastUndo" type="button">Undo</button></div>
<script src="app.js"></script>
</body>
</html>
`;
}

function stylesCss(c) {
  return `/* ${c.name} — app-specific layout only. Every colour, size and radius comes from design/tokens.css; the components from design/components.css. Do NOT redefine .shell .nav .kpis .btn .pill .tbl here: add new classes. */
.req{color:var(--muted);font-weight:400}
.row-link{color:inherit}
.row-link:hover{color:var(--accent-ink)}
th[data-sort]{cursor:pointer}
#filter button{white-space:nowrap}
${c.layout === "sidebar" ? "" : `header .brand{min-width:0;padding:0;line-height:1.2}
header .brand i{flex:none}
header>.row{flex:none}
`}@media (max-width:640px){#filter{display:flex;flex-wrap:wrap;width:100%}#filter button{flex:1 0 auto}}
${c.parent ? `.app-nav{display:flex;gap:var(--s1);margin-bottom:var(--s4)}
.pick{display:flex;gap:var(--s2)}
.pick select{flex:1;min-width:0}
.linked-head{margin:var(--s5) 0 var(--s3)}
` : ""}#detailView .page-head,#parentDetail .page-head{align-items:flex-start}
@media (max-width:640px){#detailView .page-head .row,#parentDetail .page-head .row{width:100%}#detailView .page-head .row .btn,#parentDetail .page-head .row .btn{flex:1}}
`;
}

/* The linked list's code (only written when a parent was asked for). Templates in plain words; parentNames() puts the domain's names in: PARENTS -> CUSTOMERS. */
function parentNames(text, c) {
  const P = c.parent; if (!P) return "";
  const One = P.key[0].toUpperCase() + P.key.slice(1), Many = P.many[0].toUpperCase() + P.many.slice(1);
  const up = (x) => { const u = x.replace(/([A-Z])/g, "_$1").toUpperCase(); return ["FIELD", "FIELDS", "KPI", "KPIS", "SAMPLE", "ACTION", "API"].includes(u) ? `LINKED_${u}` : u; };
  const rows = camel(c.entities);
  const names = { PARENT_FIELDS: `${up(P.key)}_FIELDS`, PARENTS: up(P.many) === up(P.key) ? `ALL_${up(P.key)}` : up(P.many), withParent: `with${One}`, rowsOfParent: `${rows}Of${One}`, parentStats: `${P.key}Stats`, renderParents: `render${Many}List`, renderParent: `render${One}`, openParentForm: `open${One}Form`, fillParentPick: `fill${One}Pick`, PARENTStore: `${P.key}Store`, PPARENTID: P.idKey, PPARENTS: P.entities, PPARENT: P.entity, PPATH: P.path, PKEY: P.key, f_PKEY: `f_${P.key}`, CROWS: c.entities, CROW: c.entity };
  return text.replace(/\b[A-Za-z_]+\b/g, (w) => (Object.hasOwn(names, w) ? names[w] : w));
}
const PARENT_PURE = String.raw`  // ---------- PPARENTS and their CROWS ----------
  // the CROWS with their PPARENT's name (and the details shown from the PPARENT) filled in
  function withParent(rows, parents) {
    var byId = {}; parents.forEach(function (p) { byId[p.id] = p; });
    return rows.map(function (row) {
      var p = byId[row.PPARENTID], out = Object.assign({}, row);
      FIELDS.forEach(function (f) { if (f.type === "link") out[f.key] = p ? p[PARENT_FIELDS[0].key] : ""; else if (f.via) out[f.key] = p ? p[f.key] : ""; });
      return out;
    });
  }
  function rowsOfParent(rows, id) { return rows.filter(function (it) { return String(it.PPARENTID) === String(id); }); }
  // what one PPARENT's page and list row show: how many CROWS, how many still open, and the money of those that were not cancelled
  function parentStats(rows, id) {
    var own = rowsOfParent(rows, id), moneyField = FIELDS.find(function (f) { return f.type === "money"; });
    return { count: own.length, _open: own.filter(isOpen).length, _total: moneyField ? own.filter(isLive).reduce(function (s, it) { return s + (Number(it[moneyField.key]) || 0); }, 0) : null };
  }
`;
const PARENT_UI = String.raw`  // ---------- PPARENTS ----------
  function parentLink(it, f) { return it[f.idKey] && it[f.key] ? '<a class="row-link" href="#/PPATH/' + it[f.idKey] + '">' + esc(it[f.key]) + "</a>" : "—"; }
  function renderParents() {
    var nameKey = PARENT_FIELDS[0].key;
    var list = PARENTStore.items.filter(function (p) { return matches(p, state.q, "", "", PARENT_FIELDS); }).map(function (p) { return Object.assign({}, p, parentStats(store.items, p.id)); });
    list = sortBy(list, state.pSortKey, state.pSortDir);
    $("#parentRows").innerHTML = list.map(function (p) {
      return "<tr>" + cells(p, PARENT_FIELDS, "#/PPATH/" + p.id) + '<td class="num" data-l="Open CROWS">' + p._open + "</td>" + (p._total == null ? "" : '<td class="num" data-l="Total">' + money(p._total) + "</td>") + '<td class="actions"><a class="btn ghost sm" href="#/PPATH/' + p.id + '" aria-label="Open ' + esc(p[nameKey]) + '">Open</a></td></tr>';
    }).join("");
    $("#parentSub").textContent = PARENTStore.items.length + " PPARENTS";
    $("#parentWrap").hidden = !list.length; $("#parentEmpty").hidden = !!list.length;
    $("#parentEmptyTitle").textContent = PARENTStore.items.length ? "No matches" : "No PPARENTS yet";
    showSort("#parentTable", state.pSortKey, state.pSortDir);
  }
  function renderParent(id) {
    var p = PARENTStore.items.find(function (x) { return String(x.id) === String(id); });
    if (!p) { location.hash = "#/PPATH"; return; }
    var name = p[PARENT_FIELDS[0].key], own = rowsOfParent(allRows(), p.id), stats = parentStats(store.items, p.id);
    $("#parentTitle").textContent = name;
    $("#parentDetailSub").textContent = stats.count + (stats.count === 1 ? " CROW" : " CROWS") + ", " + stats._open + " open" + (stats._total == null ? "" : ", " + money(stats._total) + " in total");
    $("#parentProps").innerHTML = propList(p, PARENT_FIELDS);
    var cols = FIELDS.filter(function (f) { return f.type !== "link" && !f.via; }).map(function (f) { return Object.assign({}, f, { lo: false }); });
    $("#linkedHead").innerHTML = own.length ? "<tr>" + cols.map(function (f) { return "<th" + (f.type === "money" || f.type === "number" ? ' class="num"' : "") + ">" + esc(f.label) + "</th>"; }).join("") + '<th class="actions">Actions</th></tr>' : "";
    $("#linkedRows").innerHTML = own.length ? own.map(function (it) { return "<tr>" + cells(it, cols, "#/" + it.id) + '<td class="actions"><a class="btn ghost sm" href="#/' + it.id + '">Open</a></td></tr>'; }).join("") : '<tr><td class="wrap">No CROWS for ' + esc(name) + " yet.</td></tr>";
    $("#parentAddRow").onclick = function () { openForm(null, p.id); };
    $("#parentEdit").onclick = function () { openParentForm(p); };
    $("#parentDelete").onclick = function () {
      var rows = rowsOfParent(store.items, p.id);
      if (rows.length && !confirm("Delete " + name + " and " + rows.length + (rows.length === 1 ? " CROW?" : " CROWS?"))) return;
      // the CROWS go first, so none is ever left without its PPARENT; Undo brings back both
      Promise.all(rows.map(function (r) { return store.remove(r.id); })).then(function () { return PARENTStore.remove(p.id); }).then(function () {
        location.hash = "#/PPATH";
        toast("Deleted " + name + (rows.length ? " and " + rows.length + (rows.length === 1 ? " CROW" : " CROWS") : ""), function () { return PARENTStore.upsert(p).then(function () { return Promise.all(rows.map(function (r) { return store.upsert(r); })); }); });
      });
    };
  }
  // the form's list of PPARENTS, by name; "+ New" next to it adds one without leaving the form
  function fillParentPick(selected) {
    var nameKey = PARENT_FIELDS[0].key, el = $("#f_PKEY");
    el.innerHTML = '<option value="">' + (PARENTStore.items.length ? "Choose a PPARENT" : "No PPARENTS yet: add one") + "</option>" + sortBy(PARENTStore.items, nameKey, 1).map(function (p) { return '<option value="' + p.id + '">' + esc(p[nameKey]) + "</option>"; }).join("");
    el.value = selected || "";
  }
  function openParentForm(p, after) {
    state.parentEditing = p || null; state.afterParent = after || null;
    $("#parentDlgTitle").textContent = p ? "Edit " + p[PARENT_FIELDS[0].key] : "New PPARENT";
    fillForm(PARENT_FIELDS, "p_", p);
    $("#parentDlg").showModal();
    inputOf("p_", PARENT_FIELDS[0]).focus();
  }
`;
const PARENT_WIRES = String.raw`
    if ($("#pq")) $("#pq").addEventListener("input", function (e) { state.q = e.target.value; renderParents(); });
    onSort("#parentTable", function (key) { if (state.pSortKey === key) state.pSortDir = -state.pSortDir; else { state.pSortKey = key; state.pSortDir = 1; } renderParents(); });
    $("#addParentBtn").addEventListener("click", function () { openParentForm(null); });
    $("#pickNew").addEventListener("click", function () { openParentForm(null, function (saved) { fillParentPick(saved.id); }); });
    $("#parentCancel").addEventListener("click", function () { $("#parentDlg").close(); });
    $("#parentForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var values = readForm(PARENT_FIELDS, "p_"), errors = validate(values, PARENT_FIELDS);
      if (Object.keys(errors).length) { showErrors(PARENT_FIELDS, "p_", errors); return; }
      var p = Object.assign({ id: state.parentEditing ? state.parentEditing.id : nextId(PARENTStore.items) }, coerce(values, PARENT_FIELDS));
      PARENTStore.upsert(p).then(function (saved) { $("#parentDlg").close(); if (state.afterParent) state.afterParent(saved); else route(); toast((state.parentEditing ? "Saved " : "Added ") + saved[PARENT_FIELDS[0].key]); });
    });`;

function appJs(c) {
  const enumF = statusField(c.fields), P = c.parent;
  const moneyF = c.fields.find((f) => f.type === "money");
  const dropped = droppedOptions(c.fields), over = enumF ? enumF.options.filter((o) => dropped.includes(o) || PILL_FINISHED.test(o)) : [];
  const pj = (t) => parentNames(t, c);
  const pEnum = P ? statusField(P.fields) : null;
  const pillClass = enumF || pEnum ? `function pillClass(v){ var m=${JSON.stringify({ ...(pEnum ? pillMap(pEnum.options) : {}), ...(enumF ? pillMap(enumF.options) : {}) })}; return m[v] || "plain"; }` : "function pillClass(){ return 'plain'; }";
  return `/* ${c.name} — pure functions first (tested in app.test.js), then the code that draws the page. */
(function (root) {
  "use strict";
  var FIELDS = ${JSON.stringify(c.fields.map((f, i) => (c.lo[i] ? { ...f, lo: true } : f)))};
  // The numbers at the top: one entry per tile (kpis() computes them, renderList shows them). Rename, add or replace them for the domain.
  var KPIS = ${JSON.stringify(c.kpis.map((k) => ({ key: k.key, label: k.label, rule: describeKpi(k).replace(/^.*\((.*)\)$/, "$1"), fmt: k.fmt })))};
  var SAMPLE = ${JSON.stringify(sampleRows(c.fields, 10))};
  var SAMPLE_DAY = "${SAMPLE_DAY}"; // the sample dates are written around this day; the app moves them along with the real date
${P ? pj(`  var PARENT_FIELDS = ${JSON.stringify(P.fields.map((f, i) => (P.lo[i] ? { ...f, lo: true } : f)))};
  var PARENTS = ${JSON.stringify(sampleRows(P.fields, SAMPLE_PARENTS))}; // sample ${P.entities}; each row in SAMPLE names one by ${P.idKey}
`) : ""}  // DETAIL ACTION (adapt here): the primary button on the detail view. null = no button. Set it to an object and the button
  // appears, wired: { label: "Mark contacted", run: function (it, todayISO) { return { lastContact: todayISO }; } } — run()
  // returns the fields to change; the app saves them, re-renders and shows a toast. Test run() in app.test.js via app.ACTION.
  // Add when: function (it) { return it.status !== "done"; } so the button only shows on rows it makes sense for (not on done or
  // cancelled ones). Change the status; do not overwrite a planned date.
  var ACTION = null;
  var STORE_KEY = ${JSON.stringify(`${c.slug}:items:v1`)};
  var API = ${c.api ? '"/api/items"' : "null"};

  // ---------- pure ----------
  function normalize(s) { return String(s == null ? "" : s).toLowerCase().trim(); }
  function matches(item, q, filterKey, filterValue, fields) {
    if (filterKey && filterValue && String(item[filterKey]) !== filterValue) return false;
    if (!q) return true;
    var n = normalize(q);
    return (fields || FIELDS).some(function (f) { return normalize(item[f.key]).indexOf(n) >= 0; });
  }
  function sortBy(items, key, dir) {
    var copy = items.slice();
    copy.sort(function (a, b) {
      var x = a[key], y = b[key], noX = x == null || x === "", noY = y == null || y === "";
      if (noX || noY) return noX && noY ? 0 : noX ? 1 : -1; // blanks go last, whichever way it is sorted
      if (!isNaN(Number(x)) && !isNaN(Number(y))) return (Number(x) - Number(y)) * dir;
      return String(x).localeCompare(String(y)) * dir;
    });
    return copy;
  }
  function validate(values, fields) {
    var errors = {};
    (fields || FIELDS).forEach(function (f) {${P ? `
      if (f.via) return; // belongs to the ${P.entity}
      if (f.type === "link") { if (!values[f.idKey]) errors[f.key] = "Pick a " + f.label.toLowerCase(); return; }` : ""}
      var v = values[f.key];
      if (f.req && (v == null || !String(v).trim())) errors[f.key] = f.label + " is required";
      if (f.type === "email" && v && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(v)) errors[f.key] = "Enter an address like name@example.com";
      if ((f.type === "money" || f.type === "number") && v !== "" && v != null && (isNaN(Number(v)) || Number(v) < 0)) errors[f.key] = "Enter a number of 0 or more";
      if ((f.type === "date" || f.type === "datetime") && v && isNaN(new Date(v).getTime())) errors[f.key] = f.type === "date" ? "Enter a date" : "Enter a date and time";
      if (f.type === "enum" && v && f.options.indexOf(v) < 0) errors[f.key] = "Pick one of the options";
    });
    return errors;
  }
  function coerce(values, fields) {
    var out = {};
    (fields || FIELDS).forEach(function (f) { ${P ? `if (f.via) return; if (f.type === "link") { out[f.idKey] = Number(values[f.idKey]) || null; return; } ` : ""}var v = values[f.key]; out[f.key] = (f.type === "money" || f.type === "number") ? (v === "" || v == null ? null : Number(v)) : (v == null ? "" : String(v).trim()); });
    return out;
  }
  function nextId(items) { return items.reduce(function (m, it) { return Math.max(m, Number(it.id) || 0); }, 0) + 1; }
  function parseDay(s) { if (!s) return null; var d = new Date(String(s) + (String(s).length === 10 ? "T00:00:00" : "")); return isNaN(d.getTime()) ? null : d; }
  function startOfDay(d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
  function startOfWeek(d) { var x = startOfDay(d); var day = (x.getDay() + 6) % 7; x.setDate(x.getDate() - day); return x; }
  ${over.length ? `function isLive(it) { return ${JSON.stringify(dropped)}.indexOf(String(it[${JSON.stringify(enumF.key)}])) < 0; } // it happened or still will: ${dropped.length ? `not ${dropped.join(" or ")}` : "every row"}
  function isOpen(it) { return ${JSON.stringify(over)}.indexOf(String(it[${JSON.stringify(enumF.key)}])) < 0; } // still to do` : "function isLive() { return true; }\n  function isOpen() { return true; }"}
  // the sample rows with their dates moved so that SAMPLE_DAY is today
  function sampleToday(rows, fields, now) {
    var days = Math.round((startOfDay(now ? new Date(now) : new Date()) - parseDay(SAMPLE_DAY)) / 864e5);
    return rows.map(function (row) { var r = Object.assign({}, row); fields.forEach(function (f) { var d = (f.type === "date" || f.type === "datetime") && parseDay(r[f.key]); if (d) { d.setDate(d.getDate() + days); r[f.key] = todayISO(d) + String(r[f.key]).slice(10); } }); return r; });
  }
${P ? pj(PARENT_PURE) : ""}  // ---------- the numbers at the top (one line per KPI; the business rules of the app go here too) ----------
  function kpis(items, now) {
    var today = now ? new Date(now) : new Date();
    var ws = startOfWeek(today), we = new Date(ws); we.setDate(we.getDate() + 7);
    var ds = startOfDay(today), de = new Date(ds); de.setDate(de.getDate() + 1);
    ${c.kpis.some((k) => skipsDropped(k, c)) ? `var live = items.filter(isLive); // ${dropped.join(" and ")} rows do not count in money or date tiles
    ` : ""}var out = {};
${c.kpis.map((k) => `    out[${JSON.stringify(k.key)}] = ${kpiExpr(k, c)}; // ${describeKpi(k)}`).join("\n")}
    return out;
  }${c.kpis.some((k) => k.kind === "average") ? `
  function average(rows, key) { return rows.length ? rows.reduce(function (s, it) { return s + (Number(it[key]) || 0); }, 0) / rows.length : 0; }` : ""}
  function money(v) { return "$" + (Number(v) || 0).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 }); }
  function fmtKpi(k, v) { if (k.fmt === "money") return money(v); if (k.fmt === "number1") return (Math.round((Number(v) || 0) * 10) / 10).toLocaleString("en-US"); return String(Number(v) || 0); }
  function fmtDate(s) { if (!s) return "—"; var d = parseDay(s); return d ? d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : String(s); }
  function fmtDateTime(s) { var d = parseDay(s); if (!d) return s ? String(s) : "—"; return fmtDate(s) + (String(s).length > 10 ? ", " + d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : ""); }
  function display(f, v) { if (v == null || v === "") return "—"; if (f.type === "money") return money(v); if (f.type === "date") return fmtDate(v); if (f.type === "datetime") return fmtDateTime(v); return String(v); }
  ${pillClass}
  function todayISO(now) { var d = now ? new Date(now) : new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  // BUSINESS RULES (adapt here): pure functions from the request, e.g. function needsFollowUp(it, now) { ... } — then add each
  // to \`pure\` below (so app.test.js can test it) and use it in renderList (a pill or row class) or renderDetail (ACTION).
  var pure = { FIELDS: FIELDS, KPIS: KPIS, SAMPLE: SAMPLE, ACTION: ACTION, todayISO: todayISO, matches: matches, sortBy: sortBy, validate: validate, coerce: coerce, nextId: nextId, kpis: kpis, fmtKpi: fmtKpi, parseDay: parseDay, startOfWeek: startOfWeek, money: money, fmtDate: fmtDate, fmtDateTime: fmtDateTime, display: display, pillClass: pillClass, isLive: isLive, isOpen: isOpen, sampleToday: sampleToday${P ? pj(", PARENT_FIELDS: PARENT_FIELDS, PARENTS: PARENTS, withParent: withParent, rowsOfParent: rowsOfParent, parentStats: parentStats") : ""} };
  if (typeof module !== "undefined" && module.exports) { module.exports = pure; return; }
  if (!root.document) return;

  // ---------- storage ----------
  // clean(item) is what gets saved (see below); sample() is the first-run data
  function makeStore(key, api, sample, clean) {
    function loadLocal() { try { var raw = localStorage.getItem(key); if (raw) return JSON.parse(raw); } catch (e) {} return sample(); }
    function saveLocal(items) { try { localStorage.setItem(key, JSON.stringify(items)); } catch (e) {} }
    return {
      items: [],
      load: function () { var self = this; if (!api) { self.items = loadLocal(); return Promise.resolve(self.items); } return fetch(api).then(function (r) { return r.json(); }).then(function (list) { self.items = list; return list; }).catch(function () { self.items = loadLocal(); return self.items; }); },
      upsert: function (row) {
        var self = this, item = clean ? clean(row) : row;
        var i = self.items.findIndex(function (x) { return x.id === item.id; }), isNew = i < 0;
        if (isNew) self.items.push(item); else self.items[i] = item;
        saveLocal(self.items);
        if (!api) return Promise.resolve(item);
        return fetch(api + (isNew ? "" : "/" + item.id), { method: isNew ? "POST" : "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(item) }).then(function (r) { return r.json(); }).then(function (saved) {
          if (isNew && saved && saved.id && saved.id !== item.id) { item.id = saved.id; saveLocal(self.items); } // the server gives the final id
          return item;
        }).catch(function () { return item; });
      },
      remove: function (id) { var self = this; self.items = self.items.filter(function (x) { return x.id !== id; }); saveLocal(self.items); if (!api) return Promise.resolve(); return fetch(api + "/" + id, { method: "DELETE" }).catch(function () {}); }
    };
  }
${P ? pj(`  // a row is saved with its PPARENTID only; the PPARENT's name and details are looked up, so they can never go stale
  function bare(row) { var out = Object.assign({}, row); FIELDS.forEach(function (f) { if (f.via || f.type === "link") delete out[f.key]; }); return out; }
  var store = makeStore(STORE_KEY, API, function () { return sampleToday(SAMPLE, FIELDS); }, bare);
  var PARENTStore = makeStore(${JSON.stringify(`${c.slug}:${P.path}:v1`)}, ${c.api ? JSON.stringify(`/api/${P.path}`) : "null"}, function () { return sampleToday(PARENTS, PARENT_FIELDS); });
  function allRows() { return withParent(store.items, PARENTStore.items); }`) : `  var store = makeStore(STORE_KEY, API, function () { return sampleToday(SAMPLE, FIELDS); });
  function allRows() { return store.items; }`}

  // ---------- ui ----------
  var $ = function (s) { return document.querySelector(s); };
  var state = { q: "", filter: "", sortKey: FIELDS[0].key, sortDir: 1, editing: null, undo: null${P ? `, view: "", parentEditing: null, afterParent: null, pSortKey: ${JSON.stringify(P.fields[0].key)}, pSortDir: 1` : ''} };
  var filterKey = ${enumF ? JSON.stringify(enumF.key) : "null"};
  // one table row's cells; the first one links to the row's page
  function cells(it, fields, href) {
    return fields.map(function (f, i) {
      var v = display(f, it[f.key]);
      var cls = (i === 0 ? "primary-cell" : "") + ((f.type === "money" || f.type === "number") ? " num" : "") + (/notes|address|description|issue|email|url|website|link/i.test(f.key) || f.type === "email" ? " wrap" : "") + (f.type === "email" ? " email" : "") + (f.lo ? " lo" : "");
      var inner = i === 0 ? '<a class="row-link" href="' + href + '">' + esc(f.type === "enum" ? titleCase(v) : v) + "</a>" : ${P ? `f.type === "link" ? parentLink(it, f) : ` : ""}f.type === "enum" ? '<span class="pill ' + pillClass(it[f.key]) + '">' + esc(titleCase(v)) + "</span>" : f.type === "email" ? esc(v).replace("@", "@<wbr>") : esc(v); // an address may break after the @, never mid-word
      return '<td class="' + cls.trim() + '" data-l="' + esc(f.label) + '">' + inner + "</td>";
    }).join("");
  }
  function showSort(table, key, dir) { document.querySelectorAll(table + " th[data-sort]").forEach(function (th) { th.setAttribute("aria-sort", th.dataset.sort === key ? (dir > 0 ? "ascending" : "descending") : "none"); }); }
  function renderList() {
    var items = allRows().filter(function (it) { return matches(it, state.q, filterKey, state.filter); });
    items = sortBy(items, state.sortKey, state.sortDir);
    var rows = $("#rows"); rows.innerHTML = "";
    items.forEach(function (it) {
      var tr = document.createElement("tr");
      tr.innerHTML = cells(it, FIELDS, "#/" + it.id) + '<td class="actions"><a class="btn ghost sm" href="#/' + it.id + '">Open</a></td>';
      rows.appendChild(tr);
    });
    $("#count").textContent = items.length + " of " + store.items.length;
    var empty = store.items.length === 0 || items.length === 0;
    $("#tableWrap").hidden = empty; $("#emptyState").hidden = !empty;
    if (empty && store.items.length) { $("#emptyTitle").textContent = "No matches"; $("#emptyText").textContent = "Try another search or clear the filter."; $("#emptyAdd").textContent = "Clear search"; }
    else { $("#emptyTitle").textContent = "No ${esc(c.entities)} yet"; $("#emptyText").textContent = "Add your first ${esc(c.entity)} and it will show up here."; $("#emptyAdd").textContent = "+ New ${esc(c.entity)}"; }
    var k = kpis(allRows());
    KPIS.forEach(function (kp) { var el = document.getElementById("kpi_" + kp.key); if (el) el.textContent = fmtKpi(kp, k[kp.key]); });
    $("#subline").textContent = store.items.length + " ${esc(c.entities)}" + (state.filter ? " · " + titleCase(state.filter) : "");
    showSort("#table", state.sortKey, state.sortDir);
  }
  function propList(it, fields) { return fields.map(function (f) { var v = display(f, it[f.key]); return "<dt>" + esc(f.label) + "</dt><dd>" + (${P ? `f.type === "link" ? parentLink(it, f) : ` : ""}f.type === "enum" ? '<span class="pill ' + pillClass(it[f.key]) + '">' + esc(titleCase(v)) + "</span>" : esc(v)) + "</dd>"; }).join(""); }
  function renderDetail(id) {
    var it = allRows().find(function (x) { return String(x.id) === String(id); });
    if (!it) { location.hash = "#/"; return; }
    $("#detailTitle").textContent = it[FIELDS[0].key];
    $("#detailSub").textContent = FIELDS.slice(1, 3).map(function (f) { return display(f, it[f.key]); }).join(" · ");
    $("#detailProps").innerHTML = propList(it, FIELDS);
    var ab = $("#actionBtn");
    if (ACTION && ab && (!ACTION.when || ACTION.when(it))) { ab.hidden = false; ab.textContent = ACTION.label; ab.onclick = function () { var patch = ACTION.run(it, todayISO()) || {}; var next = Object.assign({}, it, patch); store.upsert(next).then(function () { renderDetail(id); toast(ACTION.label + ": " + it[FIELDS[0].key]); }); }; } else if (ab) ab.hidden = true;
    $("#editBtn").onclick = function () { openForm(it); };
    $("#deleteBtn").onclick = function () { store.remove(it.id).then(function () { location.hash = "#/"; toast("Deleted " + it[FIELDS[0].key], function () { return store.upsert(it); }); }); };
  }
  function route() {
${P ? pj(`    var p = /^#\\/PPATH(?:\\/(\\d+))?$/.exec(location.hash);
    var m = /^#\\/(\\d+)/.exec(location.hash);
    var view = p ? "parents" : "list";
    if (view !== state.view) { state.view = view; state.q = ""; document.querySelectorAll("#q,#pq").forEach(function (el) { el.value = ""; }); if ($(".shell #q")) { $("#q").placeholder = p ? "Search PPARENTS…" : "Search ${c.entities}…"; $("#q").setAttribute("aria-label", $("#q").placeholder.slice(0, -1)); } }
    $("#listView").hidden = !!(m || p); $("#detailView").hidden = !m; $("#parentList").hidden = !p || !!p[1]; $("#parentDetail").hidden = !p || !p[1];
    document.querySelectorAll("[data-nav]").forEach(function (a) { a.classList.toggle("on", a.dataset.nav === view); });
    if (p && p[1]) renderParent(p[1]); else if (p) renderParents(); else if (m) renderDetail(m[1]); else renderList();`) : `    var m = /^#\\/(\\d+)/.exec(location.hash);
    $("#listView").hidden = !!m; $("#detailView").hidden = !m;
    if (m) renderDetail(m[1]); else renderList();`}
    window.scrollTo(0, 0);
  }
  // ---------- forms (the input of field "x" has id prefix + "x") ----------
  function inputOf(prefix, f) { return document.getElementById(prefix + f.key); }
  function formFields(fields) { return fields.filter(function (f) { return !f.via; }); }
  function fillForm(fields, prefix, item) {
    formFields(fields).forEach(function (f) { var el = inputOf(prefix, f); var v = item ? item[f.idKey || f.key] : ""; el.value = v == null || v === "" ? (f.type === "enum" && !item ? f.options[0] : "") : v; });
    showErrors(fields, prefix, {});
  }
  function readForm(fields, prefix) { var v = {}; formFields(fields).forEach(function (f) { v[f.idKey || f.key] = inputOf(prefix, f).value; }); return v; }
  function showErrors(fields, prefix, errors) {
    var first = null;
    formFields(fields).forEach(function (f) { var el = inputOf(prefix, f); var field = el.closest(".field"); var msg = errors[f.key] || ""; field.classList.toggle("err", !!msg); field.querySelector("[data-help]").textContent = msg; if (msg && !first) first = el; });
    if (first) first.focus();
  }
  function openForm(item${P ? ", preset" : ""}) {
    state.editing = item || null;
    $("#dlgTitle").textContent = item ? "Edit " + item[FIELDS[0].key] : "New ${esc(c.entity)}";
${P ? pj(`    fillParentPick();
    fillForm(FIELDS, "f_", item);
    if (!item && preset) $("#f_PKEY").value = preset; // a new row from a PPARENT's page belongs to that PPARENT`) : `    fillForm(FIELDS, "f_", item);`}
    $("#dlg").showModal();
    inputOf("f_", formFields(FIELDS)[0]).focus();
  }
${P ? pj(PARENT_UI) : ""}  var toastTimer;
  // toast("Saved X") is plain; toast("Deleted X", undo) also offers Undo and runs undo() when it is pressed. Any newer toast ends the older undo.
  function toast(text, undo) { state.undo = undo || null; $("#toastUndo").hidden = !undo; $("#toastText").textContent = text; $("#toast").hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(function () { $("#toast").hidden = true; }, undo ? 8000 : 4000); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (ch) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]; }); }
  function titleCase(s) { return String(s).replace(/[-_]/g, " ").replace(/\\b\\w/g, function (ch) { return ch.toUpperCase(); }); }

  // headers sort by click and by keyboard
  function onSort(table, sort) {
    document.querySelectorAll(table + " th[data-sort]").forEach(function (th) {
      th.tabIndex = 0;
      th.addEventListener("click", function () { sort(th.dataset.sort); });
      th.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); sort(th.dataset.sort); } });
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    $("#q").addEventListener("input", function (e) { state.q = e.target.value; ${P ? pj('if (state.view === "parents") renderParents(); else ') : ""}renderList(); });${P ? pj(PARENT_WIRES) : ""}
    var seg = $("#filter");
    if (seg) seg.addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; state.filter = b.dataset.v || ""; seg.querySelectorAll("button").forEach(function (x) { x.classList.toggle("on", x === b); }); renderList(); });
    onSort("#table", function (key) { if (state.sortKey === key) state.sortDir = -state.sortDir; else { state.sortKey = key; state.sortDir = 1; } renderList(); });
    $("#addBtn").addEventListener("click", function () { openForm(null); });
    if ($("#navNew")) $("#navNew").addEventListener("click", function (e) { e.preventDefault(); openForm(null); });
    $("#emptyAdd").addEventListener("click", function () { if (store.items.length) { state.q = ""; state.filter = ""; $("#q").value = ""; if (seg) seg.querySelectorAll("button").forEach(function (x, i) { x.classList.toggle("on", i === 0); }); renderList(); } else openForm(null); });
    $("#cancelBtn").addEventListener("click", function () { $("#dlg").close(); });
    $("#form").addEventListener("submit", function (e) {
      e.preventDefault();
      var values = readForm(FIELDS, "f_"); var errors = validate(values);
      if (Object.keys(errors).length) { showErrors(FIELDS, "f_", errors); return; }
      var item = Object.assign({ id: state.editing ? state.editing.id : nextId(store.items) }, coerce(values));
      store.upsert(item).then(function (saved) { $("#dlg").close(); route(); toast((state.editing ? "Saved " : "Added ") + allRows().find(function (x) { return x.id === saved.id; })[FIELDS[0].key]); });
    });
    $("#toastUndo").addEventListener("click", function () { var undo = state.undo; state.undo = null; $("#toast").hidden = true; if (undo) undo().then(route); });
    window.addEventListener("hashchange", route);
    ${P ? pj(`Promise.all([store.load(), PARENTStore.load()])`) : "store.load()"}.then(route);
  });
})(typeof window !== "undefined" ? window : globalThis);
`;
}

function appTestJs(c) {
  const P = c.parent, pj = (x) => parentNames(x, c);
  const dropped = droppedOptions(c.fields), st = statusField(c.fields);
  const enumF = statusField(c.fields);
  const moneyF = c.fields.find((f) => f.type === "money");
  const first = c.fields[0];
  void moneyF;
  const kpiTest = (k) => {
  const F = k.field, FJ = JSON.stringify(k.field), K = JSON.stringify(k.key);
  void F;
  if (k.kind === "count") return `  assert.strictEqual(k[${K}], app.SAMPLE.length);`;
  if (k.kind === "where" && k.values) return `  assert.strictEqual(k[${K}], app.SAMPLE.filter((it) => ${JSON.stringify(k.values)}.includes(it[${FJ}])).length);`;
  if (k.kind === "where") return `  assert.strictEqual(k[${K}], app.SAMPLE.filter((it) => String(it[${FJ}]) === ${JSON.stringify(String(k.value))}).length);\n  assert.strictEqual(app.kpis([{ [${FJ}]: ${JSON.stringify(String(k.value))} }, { [${FJ}]: "something-else" }], "2026-12-30T12:00:00")[${K}], 1, "only matching rows count");`;
  if (k.kind === "sum") return `  assert.strictEqual(k[${K}], app.SAMPLE.reduce((s, it) => s + (Number(it[${FJ}]) || 0), 0));`;
  if (k.kind === "average") return `  assert.ok(Math.abs(k[${K}] - app.SAMPLE.reduce((s, it) => s + (Number(it[${FJ}]) || 0), 0) / app.SAMPLE.length) < 1e-9);\n  assert.strictEqual(app.kpis([], "2026-12-30T12:00:00")[${K}], 0, "no rows: average 0, not NaN");`;
  if (k.kind === "week") return `  assert.strictEqual(k[${K}], app.SAMPLE.filter((it) => day(it[${FJ}]) >= day("2026-12-28") && day(it[${FJ}]) < day("2027-01-04")).length);\n  assert.strictEqual(app.kpis([{ [${FJ}]: "2027-01-05" }], "2026-12-30T12:00:00")[${K}], 0, "next week does not count");`;
  if (k.kind === "today") return `  assert.strictEqual(k[${K}], app.SAMPLE.filter((it) => String(it[${FJ}]).slice(0, 10) === "2026-12-30").length);\n  assert.strictEqual(app.kpis([{ [${FJ}]: "2026-12-30" }, { [${FJ}]: "2026-12-31" }], "2026-12-30T12:00:00")[${K}], 1, "only today counts");`;
  return "";
  };
  const body = `"use strict";
const test = require("node:test");
const assert = require("node:assert");
const app = require("./app.js");
${P ? pj('const ROWS = app.withParent(app.SAMPLE, app.PARENTS); // the sample CROWS with their PPARENT filled in\n') : ""}
test("sample data has 10 ${c.entities} with every field", () => {
  assert.strictEqual(app.SAMPLE.length, 10);
  for (const row of app.SAMPLE) for (const f of app.FIELDS) assert.ok(f.key in row, f.key);
});

test("search matches any field, case-insensitive${enumF ? ", and the filter narrows by " + enumF.label.toLowerCase() : ""}", () => {
  const first = app.SAMPLE[0];
  assert.ok(app.matches(first, String(first[${JSON.stringify(first.key)}]).slice(0, 4).toUpperCase(), null, ""));
  assert.ok(!app.matches(first, "zzzz-no-such-thing", null, ""));
  ${enumF ? `const v = ${JSON.stringify(enumF.options[0])};
  const hits = app.SAMPLE.filter((it) => app.matches(it, "", ${JSON.stringify(enumF.key)}, v));
  assert.ok(hits.length > 0 && hits.every((it) => it[${JSON.stringify(enumF.key)}] === v));` : ""}
});

test("sortBy sorts strings and numbers both ways without changing the input", () => {
  const sorted = app.sortBy(app.SAMPLE, ${JSON.stringify(first.key)}, 1);
  assert.notStrictEqual(sorted, app.SAMPLE);
  for (let i = 1; i < sorted.length; i++) assert.ok(String(sorted[i - 1][${JSON.stringify(first.key)}]).localeCompare(String(sorted[i][${JSON.stringify(first.key)}])) <= 0);
  ${moneyF ? `const desc = app.sortBy(app.SAMPLE, ${JSON.stringify(moneyF.key)}, -1);
  for (let i = 1; i < desc.length; i++) assert.ok(desc[i - 1][${JSON.stringify(moneyF.key)}] >= desc[i][${JSON.stringify(moneyF.key)}]);` : ""}
});

test("validate: the first field is required; bad numbers, emails and options are rejected; good values pass", () => {
  const empty = app.validate({});
  assert.ok(empty[${JSON.stringify(first.key)}], "required");
  for (const f of app.FIELDS) assert.strictEqual(f.key in empty, !!f.req, f.key + (f.req ? " is required" : " may be empty"));
  const good = app.coerce(Object.assign({}, app.SAMPLE[1]));
  assert.deepStrictEqual(app.validate(good), {});
  ${moneyF ? `assert.ok(app.validate(Object.assign({}, good, { [${JSON.stringify(moneyF.key)}]: "-5" }))[${JSON.stringify(moneyF.key)}]);` : ""}
  ${enumF ? `assert.ok(app.validate(Object.assign({}, good, { [${JSON.stringify(enumF.key)}]: "nope" }))[${JSON.stringify(enumF.key)}]);` : ""}
});

test("kpis: ${c.kpis.map((k) => k.label.toLowerCase()).join(", ")}; nextId follows the highest id", () => {
  // a fixed "now" (a Wednesday, local time): this week = Mon 2026-12-28 … Sun 2027-01-03, today = 2026-12-30
  const k = app.kpis(app.SAMPLE, "2026-12-30T12:00:00");
  const day = (s) => new Date(String(s).slice(0, 10) + "T00:00:00");
${c.kpis.map((k) => {
  const line = kpiTest(k);
  const src = `app.SAMPLE${skipsDropped(k, c) ? ".filter(app.isLive)" : ""}${k.where ? `.filter((it) => ${JSON.stringify(k.where.values)}.includes(it[${JSON.stringify(k.where.field)}]))` : ""}`;
  return src === "app.SAMPLE" ? line : k.where ? line.split("\n")[0].replaceAll("app.SAMPLE", src) : line.replaceAll("app.SAMPLE", src);
}).filter(Boolean).join("\n")}
  assert.strictEqual(app.KPIS.length, ${c.kpis.length});
  for (const kp of app.KPIS) assert.strictEqual(typeof app.fmtKpi(kp, k[kp.key]), "string");
  ${c.kpis.some((k) => k.fmt === "money") ? `assert.strictEqual(app.money(1240), "$1,240");` : ""}
  assert.strictEqual(app.nextId(app.SAMPLE), 11);
  assert.strictEqual(app.nextId([]), 1);
});

${c.kpis.some((k) => skipsDropped(k, c)) ? `test("${dropped.join(" and ")} rows never count in the money and date tiles", () => {
  const now = "2026-12-30T12:00:00";
  const row = { ${st.key}: ${JSON.stringify(st.options.find((o) => !dropped.includes(o)) ?? "")}${c.fields.filter((f) => isDate(f) || f.type === "money" || f.type === "number").map((f) => `, ${f.key}: ${isDate(f) ? '"2026-12-30"' : "100"}`).join("")} };
  const off = Object.assign({}, row, { ${st.key}: ${JSON.stringify(dropped[0])} });
  const one = app.kpis([row], now), both = app.kpis([row, off], now);
  for (const key of ${JSON.stringify(c.kpis.filter((k) => skipsDropped(k, c)).map((k) => k.key))}) assert.strictEqual(both[key], one[key], key);
});

` : ""}test("blank values sort last both ways, and numbers sort as numbers", () => {
  const rows = [{ v: null }, { v: 100 }, { v: 95 }, { v: "" }];
  assert.deepStrictEqual(app.sortBy(rows, "v", 1).map((r) => r.v).slice(0, 2), [95, 100]);
  assert.deepStrictEqual(app.sortBy(rows, "v", -1).map((r) => r.v).slice(0, 2), [100, 95]);
});

test("the sample dates move along with today", () => {
  const f = [{ key: "d", type: "date" }];
  assert.strictEqual(app.sampleToday([{ d: "2026-12-31" }], f, "2027-03-10T08:00:00")[0].d, "2027-03-11");
});

${P ? pj(`test("every sample CROW belongs to a PPARENT, and shows the PPARENT's current name", () => {
  for (const row of app.SAMPLE) assert.ok(app.PARENTS.some((p) => p.id === row.PPARENTID));
  const renamed = app.PARENTS.map((p) => Object.assign({}, p, { ${P.fields[0].key}: "Renamed " + p.id }));
  for (const row of app.withParent(app.SAMPLE, renamed)) assert.strictEqual(row.PKEY, "Renamed " + row.PPARENTID);
});

test("a CROW needs a PPARENT; it is saved with the PPARENT's id, not a copy of the details", () => {
  const good = app.coerce(ROWS[0]);
  assert.strictEqual(good.PPARENTID, ROWS[0].PPARENTID);
  assert.ok(!("PKEY" in good));
  assert.ok(app.validate(Object.assign({}, good, { PPARENTID: "" })).PKEY);
});

test("a PPARENT's numbers cover only their own CROWS${dropped.length ? ` and leave ${dropped.join(" and ")} ones out of the total` : ""}", () => {
  const rows = [{ PPARENTID: 1${moneyF ? `, ${moneyF.key}: 100` : ""} }, { PPARENTID: 2${moneyF ? `, ${moneyF.key}: 70` : ""} }${dropped.length ? `, { PPARENTID: 1, ${st.key}: ${JSON.stringify(dropped[0])}${moneyF ? `, ${moneyF.key}: 50` : ""} }` : ""}];
  const s = app.parentStats(rows, 1);
  assert.strictEqual(s.count, ${dropped.length ? 2 : 1});
  assert.strictEqual(s._open, 1);
  assert.strictEqual(s._total, ${moneyF ? 100 : "null"});
});

`) : ""}test("todayISO gives a YYYY-MM-DD day; ACTION is either null or { label, run, when? }", () => {
  assert.strictEqual(app.todayISO("2026-12-30T15:00:00"), "2026-12-30");
  if (app.ACTION) { assert.strictEqual(typeof app.ACTION.label, "string"); assert.strictEqual(typeof app.ACTION.run, "function"); assert.strictEqual(typeof app.ACTION.run(app.SAMPLE[0], "2026-12-30"), "object"); if (app.ACTION.when) assert.strictEqual(typeof app.ACTION.when(app.SAMPLE[0]), "boolean"); }
  else assert.strictEqual(app.ACTION, null);
});

test("display formats dates and money and shows a dash for nothing", () => {
  assert.strictEqual(app.display({ type: "text" }, ""), "—");
  assert.match(app.fmtDate("2026-12-30"), /Dec 30/);
  assert.match(app.display({ type: "datetime" }, "2026-12-30T09:30"), /Dec 30, 9:30/);
  ${moneyF ? `assert.strictEqual(app.display({ type: "money" }, 95), "$95");` : ""}
});
`;
  return P ? body.replaceAll("app.SAMPLE", "ROWS").replace("const ROWS = app.with", "const ROWS = app.with").replace(/^(const ROWS = .*)\(ROWS, /m, "$1(app.SAMPLE, ") : body;
}

function serverJs(c) {
  return `/* ${c.name} API — node:http + node:sqlite, no dependencies. Serves the app from ./public and JSON at /api/items${c.parent ? ` and /api/${c.parent.path}` : ""}. */
"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

// one table per list; "required" must be filled${c.parent ? `, "belongsTo" must name a row that exists` : ""}
const TABLES = ${JSON.stringify({ items: { fields: storedKeys(c.fields), required: storedKeys(c.fields.filter((f) => f.req)), ...(c.parent ? { belongsTo: { table: c.parent.path, key: c.parent.idKey } } : {}) }, ...(c.parent ? { [c.parent.path]: { fields: storedKeys(c.parent.fields), required: storedKeys(c.parent.fields.filter((f) => f.req)) } } : {}) })};
const PORT = Number(process.env.PORT || 3000);
const DB_PATH = process.env.DB_PATH || path.join(__dirname, "data.db");
const PUBLIC = path.join(__dirname, "public");

// the first run starts with the sample data of public/app.js
function openDb(file) {
  const db = new DatabaseSync(file);
  const app = require("./public/app.js");
  const sample = { items: app.sampleToday(app.SAMPLE, app.FIELDS)${c.parent ? parentNames(`, ${JSON.stringify(c.parent.path)}: app.sampleToday(app.PARENTS, app.PARENT_FIELDS)`, c) : ""} };
  db.exec("CREATE TABLE IF NOT EXISTS seeded (name TEXT PRIMARY KEY)"); // so deleting everything does not bring the samples back
  for (const t of Object.keys(TABLES)) {
    db.exec(\`CREATE TABLE IF NOT EXISTS "\${t}" (id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL, updated_at TEXT NOT NULL)\`);
    if (!db.prepare("SELECT 1 FROM seeded WHERE name = ?").get(t)) {
      const ins = db.prepare(\`INSERT INTO "\${t}" (id, data, updated_at) VALUES (?, ?, ?)\`);
      for (const row of sample[t]) ins.run(row.id, JSON.stringify(row), new Date().toISOString());
      db.prepare("INSERT INTO seeded (name) VALUES (?)").run(t);
    }
  }
  return db;
}
const pick = (body, fields) => { const out = {}; for (const k of fields) if (k in body) out[k] = body[k]; return out; };
const rowToItem = (r) => Object.assign(JSON.parse(r.data), { id: r.id });

function createApp(db) {
  const q = {};
  for (const t of Object.keys(TABLES)) q[t] = { list: db.prepare(\`SELECT id, data FROM "\${t}" ORDER BY id\`), one: db.prepare(\`SELECT id, data FROM "\${t}" WHERE id = ?\`), insert: db.prepare(\`INSERT INTO "\${t}" (id, data, updated_at) VALUES (?, ?, ?)\`), update: db.prepare(\`UPDATE "\${t}" SET data = ?, updated_at = ? WHERE id = ?\`), del: db.prepare(\`DELETE FROM "\${t}" WHERE id = ?\`) };
  // why this body cannot be saved in table t, or null
  const problem = (t, body) => {
    const def = TABLES[t];
    for (const k of def.required) if (body[k] == null || !String(body[k]).trim()) return k + " is required";
    if (def.belongsTo && !q[def.belongsTo.table].one.get(Number(body[def.belongsTo.key]) || 0)) return def.belongsTo.key + " does not exist";
    return null;
  };
  const json = (res, code, body) => { res.writeHead(code, { "content-type": "application/json; charset=utf-8" }); res.end(JSON.stringify(body)); };
  const readBody = (req) => new Promise((resolve, reject) => { let s = ""; req.on("data", (d) => { s += d; if (s.length > 1e6) req.destroy(); }); req.on("end", () => { try { resolve(s ? JSON.parse(s) : {}); } catch (e) { reject(e); } }); req.on("error", reject); });
  const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon" };
  return async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      const m = /^\\/api\\/([a-z0-9-]+)(?:\\/(\\d+))?$/.exec(url.pathname);
      if (m && Object.hasOwn(TABLES, m[1])) {
        const t = m[1], T = q[t], id = m[2] ? Number(m[2]) : null, now = new Date().toISOString();
        if (req.method === "GET" && id == null) return json(res, 200, T.list.all().map(rowToItem));
        if (req.method === "GET") { const r = T.one.get(id); return r ? json(res, 200, rowToItem(r)) : json(res, 404, { error: "not found" }); }
        if (req.method === "POST" && id == null) {
          const raw = await readBody(req), body = pick(raw, TABLES[t].fields), why = problem(t, body);
          if (why) return json(res, 400, { error: why });
          const wanted = Number.isInteger(raw.id) && raw.id > 0 && !T.one.get(raw.id) ? raw.id : null; // an undone delete keeps its id
          const r = T.insert.run(wanted, JSON.stringify(body), now);
          return json(res, 201, Object.assign({ id: Number(r.lastInsertRowid) }, body));
        }
        if (req.method === "PUT" && id != null) { if (!T.one.get(id)) return json(res, 404, { error: "not found" }); const body = pick(await readBody(req), TABLES[t].fields), why = problem(t, body); if (why) return json(res, 400, { error: why }); T.update.run(JSON.stringify(body), now, id); return json(res, 200, Object.assign({ id }, body)); }
        if (req.method === "DELETE" && id != null) {
          for (const [other, def] of Object.entries(TABLES)) if (def.belongsTo?.table === t && q[other].list.all().some((r) => Number(rowToItem(r)[def.belongsTo.key]) === id)) return json(res, 409, { error: "still in use by " + other });
          T.del.run(id); return json(res, 204, {});
        }
        return json(res, 405, { error: "method not allowed" });
      }
      // static files from ./public (no path escapes)
      let file = path.normalize(path.join(PUBLIC, decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname)));
      if (!file.startsWith(PUBLIC)) return json(res, 403, { error: "forbidden" });
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return json(res, 404, { error: "not found" });
      res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
      fs.createReadStream(file).pipe(res);
    } catch (e) {
      json(res, 500, { error: String(e && e.message || e) });
    }
  };
}

if (require.main === module) {
  const server = http.createServer(createApp(openDb(DB_PATH)));
  server.listen(PORT, "127.0.0.1", () => console.log("${c.name} running at http://127.0.0.1:" + PORT));
}
module.exports = { createApp, openDb, TABLES };
`;
}

function apiTestJs(c) {
  const P = c.parent;
  const tested = P ? { path: P.path, n: SAMPLE_PARENTS, field: P.fields[0] } : { path: "items", n: 10, field: c.fields[0] };
  const first = tested.field.key;
  return `"use strict";
const test = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const { createApp, openDb } = require("../server.js");

function start() {
  const server = http.createServer(createApp(openDb(":memory:")));
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, base: "http://127.0.0.1:" + server.address().port })));
}

test("the API lists the sample data, creates, reads, updates and deletes an item, and rejects a blank ${tested.field.label.toLowerCase()}", async () => {
  const { server, base } = await start();
  try {
    const list = await (await fetch(base + "/api/${tested.path}")).json();
    assert.strictEqual(list.length, ${tested.n});
    const bad = await fetch(base + "/api/${tested.path}", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ${first}: "" }) });
    assert.strictEqual(bad.status, 400);
    const created = await (await fetch(base + "/api/${tested.path}", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.assign({}, list[0], { ${first}: "Created one", id: undefined })) })).json();
    assert.strictEqual(created.${first}, "Created one");
    assert.ok(created.id > ${tested.n});
    const got = await (await fetch(base + "/api/${tested.path}/" + created.id)).json();
    assert.strictEqual(got.${first}, "Created one");
    const upd = await (await fetch(base + "/api/${tested.path}/" + created.id, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.assign({}, got, { ${first}: "Renamed" })) })).json();
    assert.strictEqual(upd.${first}, "Renamed");
    assert.strictEqual((await fetch(base + "/api/${tested.path}/" + created.id, { method: "DELETE" })).status, 204);
    assert.strictEqual((await fetch(base + "/api/${tested.path}/" + created.id)).status, 404);
    const page = await fetch(base + "/");
    assert.strictEqual(page.status, 200);
    assert.match(await page.text(), /design\\/tokens\\.css/);
    assert.strictEqual((await fetch(base + "/../server.js")).status, 404);
  } finally {
    server.close();
  }
});
${P ? `
test("the API refuses a ${c.entity} without an existing ${P.entity}, and deleting a ${P.entity} who still has ${c.entities}", async () => {
  const { server, base } = await start();
  const send = (method, url, body) => fetch(base + url, { method, headers: { "content-type": "application/json" }, body: body && JSON.stringify(body) });
  try {
    const row = (await (await fetch(base + "/api/items")).json())[0];
    assert.strictEqual((await send("POST", "/api/items", Object.assign({}, row, { ${P.idKey}: 9999 }))).status, 400);
    assert.strictEqual((await send("DELETE", "/api/${P.path}/" + row.${P.idKey})).status, 409);
    assert.strictEqual((await send("DELETE", "/api/items/" + row.id)).status, 204);
    const back = await (await send("POST", "/api/items", row)).json();
    assert.strictEqual(back.id, row.id, "an undone delete keeps its id");
  } finally {
    server.close();
  }
});
` : ""}`;
}

function readme(c) {
  return `# ${c.name}

${c.layout === "phone" ? "A phone-first" : "A"} ${c.entities} app (${c.layout} layout${c.api ? ", with a Node API" : ", static, no build step"}). The fields, the KPI tiles and the sample data are defined once, in app.js (\`FIELDS\`, \`KPIS\`, \`SAMPLE\`): read them there rather than here, so this file never goes stale.
${c.parent ? `\nEvery ${c.entity} belongs to a ${c.parent.entity}. The ${c.entity} stores only \`${c.parent.idKey}\`; the ${c.parent.entity}'s name and details are looked up when shown.\n` : ""}
## Run
${c.api ? "- `node server.js` then open http://127.0.0.1:3000 (data in data.db; `PORT=` and `DB_PATH=` to change)\n- tests: `node --test`" : "- open index.html in a browser (data is kept in localStorage; sample data loads the first time)\n- tests: `node --test app.test.js`"}

## Where things are
- \`design/\` — tokens + components (colours, sizes and shared components)
- \`index.html\` — the list screen, the detail view, the add/edit dialog, the empty state
- \`app.js\` — pure functions on top (tested), DOM code below; \`FIELDS\` drives columns, form, validation and sample data; \`KPIS\` + \`kpis()\` are the numbers at the top
- \`styles.css\` — app-specific classes only (never redefine design-system classes)
${c.api ? "- `server.js` — node:http + node:sqlite JSON API, static files from public/\n- `test/api.test.js` — CRUD through a real server on a random port" : ""}

## Change it
- Add a field: add it to \`FIELDS\` in app.js, a \`<th data-sort>\` and a form \`.field\` in index.html; sample data and validation follow the type.
- New screen: a new \`<section hidden>\` + a hash route in \`route()\`.
- A business rule (overdue, needs follow-up, over budget…): a pure function next to \`kpis()\` in app.js, a test in app.test.js, then use it in \`renderList\`/\`renderDetail\` (a pill, a row class, a button).
- Another KPI: add a line in \`kpis()\`, an entry in \`KPIS\`, a tile in index.html with id \`kpi_<key>\`.
`;
}

/** Generate all files in memory: { files: { relPath: text }, choices }. */
export function generateScaffold(input = {}) {
  const c = resolveScaffold(input);
  const files = {};
  const appDir = c.api ? "public/" : "";
  files[`${appDir}index.html`] = indexHtml(c);
  files[`${appDir}styles.css`] = stylesCss(c);
  files[`${appDir}app.js`] = appJs(c);
  files[`${appDir}app.test.js`] = appTestJs(c);
  if (c.api) {
    files["server.js"] = serverJs(c);
    files["test/api.test.js"] = apiTestJs(c);
    files["package.json"] = JSON.stringify({ name: c.slug, version: "0.1.0", private: true, scripts: { start: "node server.js", test: "node --test test/api.test.js public/app.test.js" } }, null, 2);
  } else {
    files["package.json"] = JSON.stringify({ name: c.slug, version: "0.1.0", private: true, scripts: { test: "node --test app.test.js" } }, null, 2);
  }
  files["README.md"] = readme(c);
  return { files, config: c, appDir };
}

/** The file writeScaffold leaves in the folder so the delivery gate can tell, in any later message, whether app.js / app.test.js were adapted. */
export const SCAFFOLD_MARKER = ".scaffold.json";

/** Write the scaffold + its design system into `folder`. Refuses a folder that already has an index.html or app.js. */
export function writeScaffold(folder, input = {}) {
  const g = generateScaffold(input);
  const appFolder = g.appDir ? path.join(folder, g.appDir.replace(/\/$/, "")) : folder;
  for (const probe of ["index.html", "app.js", "server.js"]) if (fs.existsSync(path.join(folder, probe)) || fs.existsSync(path.join(appFolder, probe))) return { ok: false, reason: `${folder} already has ${probe}; a scaffold only starts an empty folder (pick a new folder, or edit what is there)` };
  fs.mkdirSync(appFolder, { recursive: true });
  for (const [rel, text] of Object.entries(g.files)) { const full = path.join(folder, rel); fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, text); }
  const ds = writeDesignSystem(appFolder, { name: input.name, category: input.category || (g.config.layout === "phone" ? "mobile-app" : "business-app"), mood: input.mood, theme: input.theme, density: input.density, hue: input.hue, font: input.font });
  // the marker the delivery gate reads in a LATER chat message (the adapt rule): what the scaffold wrote, by hash
  const sha = (t) => crypto.createHash("sha1").update(t).digest("hex");
  const marker = { at: new Date().toISOString(), appDir: g.appDir, files: { [`${g.appDir}app.js`]: sha(g.files[`${g.appDir}app.js`]), [`${g.appDir}app.test.js`]: sha(g.files[`${g.appDir}app.test.js`]) } };
  try { fs.writeFileSync(path.join(folder, SCAFFOLD_MARKER), JSON.stringify(marker, null, 2)); } catch { /* the gate then only knows this message */ }
  return { ok: true, folder, appFolder, appDir: g.appDir, files: Object.keys(g.files), design: ds, config: g.config, contents: g.files, designContents: null };
}

export const SCAFFOLD_TOOL = {
  type: "function",
  function: {
    name: "scaffold_app",
    description:
      "Start a new app from a WORKING, tested, lint-clean scaffold on a generated design system, in one call: list screen with search, filter, KPI tiles, sortable table that becomes cards on phones, add/edit dialog with validation, detail view, empty state, undo toast, localStorage persistence, 10 sample rows, node tests — from a field list. layout: sidebar (desktop tools), topbar (sites, simple apps) or phone (tab bar). api:true adds server.js (node:http + node:sqlite JSON REST at /api/items, static files from public/) with API tests. ALWAYS pass kpis: the domain's own numbers (e.g. 'Open orders', 'Revenue this month', 'Follow-ups due'), not the generic defaults. The scaffold is a START: a project folder cannot be delivered until app.js and app.test.js were adapted to the request after it (a business rule with a test, a real detail action). Then run_tests; look_at_page; deliver. Use it for every new CRUD-shaped app instead of writing index.html from scratch. For concepts: scaffold each concept folder with a different layout/mood/hue.",
    parameters: {
      type: "object",
      properties: {
        folder: { type: "string", description: "An empty (or new) project folder." },
        name: { type: "string", description: "The app's name." },
        entity: { type: "string", description: "What one row is: 'customer', 'work order', 'invoice'…" },
        fields: { type: "array", items: { type: "string" }, description: "Up to 8, first is the row's title. Add ! for a field that must be filled ('owner!', 'due!:date'). 'name' | 'status:open|scheduled|done' (enum → filter + pill) | 'due:date' (a day) | 'when:datetime' (a day AND time: appointments, bookings) | 'price:money' | 'phone:phone' | 'email:email' | 'notes:text'. Type is guessed from the name when omitted." },
        kpis: {
          type: "array",
          maxItems: 4,
          items: { type: "object", properties: { label: { type: "string", description: "The tile's label in the domain's words: 'Open orders', 'Won this week'." }, rule: { type: "string", description: `One of: ${KPI_RULES}. Field = a field name from fields; value = one of its options. Cancelled and no-show rows never count in sum, average, today or this-week tiles. Narrow a tile to what its label says: 'sum price where status=paid' for Collected, 'count this week when where status=scheduled' for Scheduled this week.` } }, required: ["label", "rule"] },
          description: "Up to 4 numbers for the top of the list screen, named for the domain. Example for customers with status:lead|active|churned, lastContact:date, value:money: [{label:'Customers',rule:'count'},{label:'Active',rule:'count where status=active'},{label:'Contacted this week',rule:'count this week lastContact'},{label:'Pipeline value',rule:'sum value'}]. Without it the tiles get generic labels, which a delivery should not keep.",
        },
        parent: {
          type: "object",
          properties: { entity: { type: "string", description: "'customer', 'client', 'property'…" }, fields: { type: "array", items: { type: "string" }, description: "Up to 6, first is its name: ['name', 'address', 'phone:phone', 'email:email', 'notes:text']" } },
          required: ["entity", "fields"],
          description: "A second, LINKED list, when the request names two things and one belongs to the other ('customers and jobs', 'clients and invoices'). entity/fields are then the jobs, parent the customers: each job picks a customer instead of retyping one, customers get their own list, page (with their jobs and totals) and form. Do not repeat the customer's name or phone in fields; list an address there only to show it as a column.",
        },
        layout: { type: "string", enum: ["sidebar", "topbar", "phone"] },
        api: { type: "boolean", description: "true = Node API + SQLite + API tests; false = static app with localStorage." },
        category: { type: "string", enum: ["saas-dashboard", "business-app", "mobile-app", "ai-command-center", "site", "other"] },
        mood: { type: "string", enum: ["calm", "bold", "warm", "technical"] },
        theme: { type: "string", enum: ["light", "dark", "auto"] },
        density: { type: "string", enum: ["dense", "comfortable", "airy"] },
        hue: { type: "string", description: "Brand hue: colour name, 0–360 or hex." },
      },
      required: ["folder", "name", "entity", "fields"],
    },
  },
};

/** The tool handler. Never throws. */
/**
 * The edit map (Michael 01-01): where to adapt, with line numbers and the exact line to hand edit_file as old_text, so the
 * model never has to read the files the scaffold just wrote (sandbox 12-30: 156 shell dumps of these files before one edit).
 */
export function editMap(r) {
  const app = r.appDir; const js = String(r.contents[`${app}app.js`] || "").split("\n"); const html = String(r.contents[`${app}index.html`] || "").split("\n"); const tests = String(r.contents[`${app}app.test.js`] || "").split("\n");
  const at = (lines, re) => { const i = lines.findIndex((l) => re.test(l)); return i < 0 ? null : { n: i + 1, text: lines[i] }; };
  const show = (hit, max = 150) => (hit ? `L${hit.n}: ${hit.text.trim().length > max ? hit.text.trim().slice(0, max) + "…" : hit.text.trim()}` : "(not found)");
  const fields = at(js, /^\s*var FIELDS = /), kpisVar = at(js, /^\s*var KPIS = /), sample = at(js, /^\s*var SAMPLE = /), action = at(js, /^\s*var ACTION = null;/), kpisFn = at(js, /^\s*function kpis\(items, now\)/), rules = at(js, /^\s*\/\/ BUSINESS RULES/), pure = at(js, /^\s*var pure = \{/), render = at(js, /^\s*function renderList\(\)/);
  const parent = r.config?.parent, parents = parent && at(js, /^\s*var [A-Z_]+ = .*\/\/ sample /), stats = parent && at(js, /^\s*function \w+Stats\(/);
  const kpiTile = at(html, /id="kpi_/), h1 = at(html, /<h1>/), th = at(html, /<th[ >]/);
  const lastTest = tests.length;
  return [
    `EDIT MAP — you do NOT need to read ${app}app.js, ${app}index.html or ${app}app.test.js: everything to adapt is here, with line numbers and the exact line (copy it as edit_file old_text):`,
    `- ${app}app.js ${show(fields, 110)} → the columns, form, validation and sample data follow FIELDS (keys, labels, types, options)`,
    `- ${app}app.js ${show(kpisVar, 110)} and ${show(kpisFn)} → the tiles' names and numbers (out["<key>"] = …); index.html tiles: ${show(kpiTile, 90)}`,
    `- ${app}app.js ${show(sample, 80)} → replace with 10 rows in the domain's words (dates around SAMPLE_DAY 2026-12-30: the app moves them to the real today)`,
    ...(parent ? [`- ${app}app.js ${show(parents, 80)} → the ${parent.entities}; each row in SAMPLE names one by ${parent.idKey}. The ${parent.entity} list, page, form, delete with undo and the pick in the ${r.config.entity} form are all wired and tested: do not rebuild them. Per-${parent.entity} numbers: ${show(stats, 90)}`] : []),
    `- ${app}app.js ${show(action)} → the detail view's action: set ACTION = { label: "…", when: function (it) { return <true only for rows it applies to, e.g. not done or cancelled>; }, run: function (it, todayISO) { return { <field>: <value> }; } } and the button is wired (appears when it applies, saves, toasts)`,
    `- ${app}app.js ${show(rules)} → add pure business rules under this comment; add each to ${show(pure, 60)}; use them in ${show(render)} (a pill or row class)`,
    `- ${app}app.test.js ends at L${lastTest}: append test("…", () => { … }) blocks there (app.<name> for anything in pure)`,
    `- ${app}index.html: copy in the domain's words — ${show(h1, 80)}; table headers from ${show(th, 80)}; add nothing that app.js does not wire (a button without a handler fails the Inspector)`,
    `- ${app}styles.css: NEW classes only. README.md: leave it, it does not list fields or KPIs.`,
  ].join("\n");
}
export function scaffoldApp(args = {}, { resolve = (p) => p, onFileChange } = {}) {
  try {
    if (typeof args.folder !== "string" || !args.folder.trim()) return "error: folder is required";
    const folder = resolve(args.folder);
    const r = writeScaffold(folder, args);
    if (!r.ok) return `error: ${r.reason}`;
    if (typeof onFileChange === "function") for (const rel of r.files) { const full = path.join(folder, rel); try { onFileChange({ path: full, file: full, before: "", after: r.contents[rel] }); } catch { /* the panel is a bonus */ } }
    const c = r.config;
    return [
      `SCAFFOLD WRITTEN to ${folder} (${c.layout} layout${c.api ? ", with API" : ", static"}): ${r.files.join(", ")} + design/ (${r.design.choices.mood} · ${r.design.choices.theme} · ${r.design.choices.density} · hue ${r.design.choices.hue}).`,
      `Entity: ${c.entity} with fields ${c.fields.map((f) => `${f.key}:${f.type}${f.via ? ` (shown from the ${f.via})` : ""}${f.options.length ? `(${f.options.join("|")})` : ""}`).join(", ")}. 10 sample rows, search, ${c.fields.some((f) => f.type === "enum") ? "filter, " : ""}sorting, add/edit dialog with validation, detail view (#/id), delete with undo, empty state.${c.parent ? ` Linked list: every ${c.entity} belongs to a ${c.parent.entity} (${c.parent.fields.map((f) => f.key).join(", ")}), with its own list and page at #/${c.parent.path}.` : ""}`,
      `KPIs${c.kpisCustom ? "" : ` (GENERIC DEFAULTS, no kpis were given: rename them for the domain in ${r.appDir}app.js KPIS/kpis() + index.html before delivering)`}: ${c.kpis.map(describeKpi).join(" · ")}.${c.kpisSkipped.length ? `\n${c.kpisSkipped.map((s) => `- ${s}`).join("\n")}` : ""}`,
      editMap(r),
      `Next: run_tests ${folder} (should pass as written) → ADAPT it to the request in ${r.appDir}app.js + ${r.appDir}app.test.js: at least one business rule from the request as a pure function with a test, a real action on the detail view, sample data and copy in the domain's words (FIELDS drives columns, form, validation; KPIS + kpis() the numbers) → run_tests again → look_at_page ${c.api ? "the dev server URL" : folder} desktop and phone → deliver. A scaffold that was not adapted (app.js and app.test.js unchanged) is refused at delivery. Keep styles.css to NEW classes only; colours and sizes come from design/tokens.css.${c.api ? ` Start the API with dev_server (node server.js, PORT=…).` : ""}`,
    ].join("\n");
  } catch (e) {
    return `error: could not write the scaffold: ${String(e?.message || e).slice(0, 160)}`;
  }
}
