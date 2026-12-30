/**
 * The design check (Michael, 2026-12-28): when the assistant LOOKS at a page or a phone screen it built, the vision model
 * grades the screenshot against the matching reference app in skills/design-gallery (SaaS dashboard, business app,
 * mobile app, AI command center) — against that reference's own "Why this works" notes, not against taste — and the
 * result goes into the look's text as a DESIGN CHECK block. The done gate reads that block (parseDesignCheck): a D or F
 * after the last change is missing evidence (fix and look again) and refuses deliver(); the Inspector sees the grade in
 * the evidence; the closing note shows it to Michael. Pages that match no category get the general six-layers notes.
 *
 * The coder model never sees pixels, so this is the one place a picture becomes words it can act on. Never throws;
 * CHAT_DESIGN_CHECK=0 turns it off.
 *
 * THE POLISH PASS (Michael, 12-29 "push from B to A"). Every B since the design system exists carried the same gap,
 * "status uses colour alone, no dot" — while the pills had a 7px dot the 8b vision model cannot see; asked to look for
 * polish it then INVENTED cut-off text on both devices. So the page is measured first (design-lint.js, in the DOM:
 * pills with dots, text really cut off at an edge or by an ellipsis) and the measurement decides those two kinds of gap:
 * a dot gap is dropped when the dots are there, a truncation gap is dropped unless measured, a measured cut-off is
 * added. When the first pass says B and no gap survives, a second question asks what separates the page from an A,
 * with the facts stated; its A or B is the grade. Both passes are logged. CHAT_POLISH_PASS=0 keeps the first pass only. Tests script the answer by pointing the vision base at a local server, or by
 * passing `ask` with a base that is not reachable (the native route then falls back to it).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { patternHints } from "./design-kb.js";
import { clippedGap } from "./design-lint.js";
import { gradeWithCloud, graderEnabled, costLine } from "./design-grader.js";

export const GALLERY_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "design-gallery");

export const REFERENCES = Object.freeze({
  "saas-dashboard": { name: "SaaS dashboard", file: "saas-dashboard.html", words: /\b(dashboards?|kpis?|metrics?|analytics|revenue|conversions?|mrr|churn|saas|insights?|stats?|charts?)\b/i },
  "business-app": { name: "Business application (CRM)", file: "business-app.html", words: /\b(crm|leads?|customers?|clients?|invoices?|orders?|inventory|stock|admin|employees?|staff|tickets?|records?|bookings?|appointments?|back ?office|pipeline)\b/i },
  "mobile-app": { name: "Mobile application", file: "mobile-app.html", words: /\b(mobile|android|apk|ios|phone app|app for (?:my |the )?phone|wallet|on (?:my|the) phone)\b/i },
  "ai-command-center": { name: "AI command center", file: "ai-command-center.html", words: /\b(agents?|jobs?|workers?|queues?|servers?|gpu|vram|command cent(?:er|re)|monitoring|ops|logs?|runs?)\b/i },
});

/** For a page that matches no category: the six layers in a form the eyes can check. */
export const GENERIC_NOTES = Object.freeze([
  "One clear hierarchy: the most important thing is the largest, boldest or highest-contrast element and the eye lands on it first; the main action is the most obvious control.",
  "Even, generous spacing: related things close together, unrelated things apart, nothing touching an edge, one consistent padding and corner radius.",
  "One type scale (about 12/14/16/20/28px), one accent colour used only for primary actions and key highlights, a neutral grey ramp, text contrast high enough to read easily.",
  "Fits the screen it is shown on: nothing clipped or overflowing, no sideways scrolling, text lines not too long, touch targets at least 44px on a phone.",
  "Controls look like controls (buttons look pressable, links look like links) and the states are designed: empty, loading, error and success are not blank.",
  "Consistency: the same kind of element looks the same everywhere (buttons, cards, inputs, rows).",
  "Looks finished, not default: no unstyled browser defaults, no default serif font, no raw underlined blue links unless intended, nothing overlapping or misaligned.",
]);

/** Every graded check, one JSON line, in the data folder (Michael asked for the grades to be auditable, 2026-12-29). */
export function designLogPath(env = process.env) { return path.join(env.CONTROL_CENTER_DATA_DIR || path.resolve(process.cwd(), "data"), "design-checks.jsonl"); }
export function logDesignCheck(entry, env = process.env) {
  try { const f = designLogPath(env); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.appendFileSync(f, `${JSON.stringify(entry)}\n`); } catch { /* a log that cannot be written never breaks a look */ }
}

export const DESIGN_CHECK_RE = /^DESIGN CHECK vs reference "([^"]+)"(?: \([^)]*\))?: grade ([A-F])\b/m;
export const designEnabled = (env = process.env) => env.CHAT_DESIGN_CHECK !== "0";
export const polishEnabled = (env = process.env) => env.CHAT_POLISH_PASS !== "0";

/** What the page's own DOM proved (design-lint's measurement `R`), in words for the vision model and for the reconciliation. */
export function measuredFacts(R, { device = "desktop" } = {}) {
  const f = { measured: false, confirmed: [], pillsDotted: false, contrastOk: false, alignOk: false, clipped: [], clippedN: 0 };
  if (!R || typeof R !== "object") return f;
  f.measured = true;
  if (R.pills && R.pills.n > 0 && R.pills.dots >= R.pills.n) { f.pillsDotted = true; f.confirmed.push(`every status pill (${R.pills.n}) shows a coloured dot before its word (dot + word)`); }
  if (R.defaultFont === false) f.confirmed.push("no browser-default font");
  if (Array.isArray(R.contrast) && !R.contrast.length) { f.contrastOk = true; f.confirmed.push("every text passes its contrast ratio (measured on every text element, buttons included)"); }
  if (Array.isArray(R.targets) && !R.targets.length) f.confirmed.push(`no control under 24px${device === "phone" && Array.isArray(R.smallTargets) && !R.smallTargets.length ? ", none under 36px" : ""}`);
  const sizes = Object.keys(R.fontSizes || {}).length;
  if (sizes && sizes <= 8) f.confirmed.push(`one type scale (${sizes} sizes)`);
  const acc = Object.keys(R.accents || {}).length;
  if (acc <= 2) f.confirmed.push(acc ? `${acc} accent colour${acc > 1 ? "s" : ""} on large elements` : "no competing accent colours");
  const kpiAligns = Object.keys(R.align?.kpi || {}).length;
  if (R.align && kpiAligns <= 1 && !(R.align.numLeft > 0)) { f.alignOk = true; f.confirmed.push(`alignment is consistent: ${kpiAligns ? "every KPI value shares one alignment" : "no KPI value"}${R.align.num ? `, all ${R.align.num} number cells are right-aligned` : ""}; text columns (names, phones, emails) are left-aligned on purpose, like the reference`); }
  f.clipped = Array.isArray(R.clipped) ? R.clipped.slice(0, 5) : [];
  f.clippedN = R.clippedN || f.clipped.length;
  if (!f.clippedN) f.confirmed.push("no text is cut off at an edge or by an ellipsis");
  return f;
}

const DOT_GAP_RE = /\b(dots?|colou?r[- ]?(alone|only|blind)|without (a )?dot|no dot)\b/i;
const CONTRAST_GAP_RE = /\b(contrast|unreadable|hard to read|too (light|faint|pale)|low[- ]contrast|(text|label) (is )?(invisible|washed))\b/i;
const ALIGN_GAP_RE = /\b(align|aligned|alignment|line up|lined up|centered|centred)\b/i;
const CLIP_GAP_RE = /\b(truncat|cut[- ]?off|cut at|clipp|ellips|overflow|runs? off|out of (the )?(frame|screen|view)|not fully visible|partially (visible|hidden|cut))/i;
/** The verdict against the facts: { v, dropped }. Measurement decides dots, contrast and cut-off text; the rest is the model's. */
export function reconcile(v, facts) {
  if (!v || !facts?.measured) return { v, dropped: [] };
  const dropped = [], gaps = [];
  for (const g of v.gaps || []) {
    if (facts.pillsDotted && DOT_GAP_RE.test(g)) { dropped.push(g); continue; }
    if (facts.contrastOk && CONTRAST_GAP_RE.test(g)) { dropped.push(g); continue; } // the page measured every text's ratio; the eyes guess
    if (facts.alignOk && ALIGN_GAP_RE.test(g)) { dropped.push(g); continue; } // measured: KPI values share one alignment, number cells are right-aligned; the rest is text
    if (CLIP_GAP_RE.test(g)) { dropped.push(g); continue; }
    gaps.push(g);
  }
  if (facts.clippedN > 0) gaps.unshift(clippedGap(facts));
  // text the page measured as cut off is a gap whatever the eyes said: no A with it (seen 12-30: a cloud "A" over ten cut-off row actions)
  return { v: { ...v, grade: facts.clippedN > 0 && v.grade === "A" ? "B" : v.grade, gaps: gaps.slice(0, 5) }, dropped };
}

/**
 * The second question, asked after a first B: is it an A now, and if not, what exactly is still unpolished? `claims` are
 * the first look's gaps (a small model's; given to a stronger critic to confirm or dismiss — a dismissed claim is no gap).
 */
export function polishPrompt(ref, notes, facts, { device = "desktop", claims = [] } = {}) {
  return [
    `You are a senior product designer doing the FINAL polish review of a ${device} screenshot of an app a reviewer already graded B (good, small gaps) against this reference standard: "${ref.name}". Decide whether it is an A now.`,
    "The reference works because:",
    ...notes.map((n, i) => `${i + 1}. ${n}`),
    ...(facts.confirmed.length ? ["CONFIRMED BY MEASUREMENT in the page (true even if too small to see at this image size; never list these as gaps):", ...facts.confirmed.map((f) => `- ${f}`)] : []),
    ...(claims.length ? ["CLAIMED BY A FIRST LOOK from a small vision model (often wrong; check each against the picture — keep it as a gap only if you can see it yourself, otherwise leave it out):", ...claims.map((c) => `- ${c}`)] : []),
    "Look for what a careful human would still fix: a row or tile that does not align with its neighbours, uneven spacing between like elements, two type sizes where one is expected, placeholder or generic copy ('Item', 'Lead 2', 'Lorem'), an empty area that looks unfinished, a control that does not look like a control, numbers that do not line up, pills or buttons of different sizes in one row. Judge only what is visible; name the element and say what you see next to what it should be. You cannot see details under about 10 pixels: never report missing dots, thin borders or icons. Text that is cut off is measured separately: do not report it.",
    "Grade A = nothing visible left to fix; B = at least one such gap you can point at. An A with a visible gap is wrong; a B with no nameable gap is also wrong.",
    'Answer with ONE JSON object and nothing else: {"grade":"A|B","default_styling":false,"matches":["what is already right, a few words each"],"gaps":["element — what you see — the fix"]}. At most 3 gaps, most visible first; an empty list with an A.',
  ].join("\n");
}

/** Which reference a build should be compared with. Android screens are always the mobile reference. */
export function pickReference({ userText = "", pageText = "", title = "", android = false } = {}) {
  if (android) return { id: "mobile-app", ...REFERENCES["mobile-app"] };
  const strong = `${title}\n${userText}`;
  const weak = String(pageText || "").slice(0, 4000);
  let best = null;
  for (const [id, ref] of Object.entries(REFERENCES)) {
    const s = (strong.match(new RegExp(ref.words.source, "gi")) || []).length * 2 + (weak.match(new RegExp(ref.words.source, "gi")) || []).length;
    if (s > 0 && (!best || s > best.score)) best = { id, score: s };
  }
  if (!best) return { id: "generic", name: "the six layers (general)", file: "" };
  return { id: best.id, ...REFERENCES[best.id] };
}

const notesCache = new Map();
/** The "Why this works" notes of a reference page (its <aside class="why"> list), as plain sentences. */
export function referenceNotes(id, dir = GALLERY_DIR) {
  if (id === "generic" || !REFERENCES[id]) return [...GENERIC_NOTES];
  const key = `${dir}|${id}`;
  if (notesCache.has(key)) return notesCache.get(key);
  let notes = [];
  try {
    const html = fs.readFileSync(path.join(dir, REFERENCES[id].file), "utf8");
    const aside = /<aside class="why"[^>]*>([\s\S]*?)<\/aside>/i.exec(html)?.[1] || "";
    notes = [...aside.matchAll(/<li>([\s\S]*?)<\/li>/gi)].map((m) =>
      m[1].replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim(),
    ).filter(Boolean);
  } catch { notes = []; }
  if (!notes.length) notes = [...GENERIC_NOTES];
  notesCache.set(key, notes);
  return notes;
}

/** The question for the vision model. */
export function designPrompt(ref, notes, { device = "desktop", facts = null } = {}) {
  return [
    `You are a strict but fair UI design reviewer. Grade the DESIGN of this screenshot (a ${device} view of an app someone just built) against this reference standard: "${ref.name}".`,
    "The reference works because:",
    ...notes.map((n, i) => `${i + 1}. ${n}`),
    ...(facts?.confirmed?.length ? ["CONFIRMED BY MEASUREMENT in the page's own DOM (true even if too small to see here; never list these as gaps):", ...facts.confirmed.map((f) => `- ${f}`)] : []),
    "Judge only what is visible in the screenshot. Do not judge features, data or code. Compare against the reasons above, not personal taste. Only list a gap you can point to: name the element and say what you see next to what it should be (e.g. 'the Referral bar fill is as long as the Organic fill although it says 8%'); if you are not sure something is wrong, leave it out — a short true list beats a long guessed one. You cannot reliably see details under about 10 pixels in this image: do NOT report missing status dots, thin borders, thin bar fills or small icons as gaps. The reference's own colours are examples, not rules: any single consistent accent colour (green, orange, blue) is right; report colour only when several accents compete or meaning is carried by colour alone. A page in browser-default styling (default serif font, bare table borders, plain blue links, unstyled inputs, text where there should be tiles or cards) is a D even when its reading order is right.",
    'Answer with ONE JSON object and nothing else: {"grade":"A|B|C|D|F","default_styling":true|false,"matches":["reasons this screenshot already does well, a few words each"],"gaps":["one specific visible problem — then the concrete fix, e.g. KPI tiles are different heights — give them one fixed inner layout"]}',
    "default_styling is true when the page shows browser-default styling: a default serif font (Times), bare black table borders, plain underlined blue links, unstyled grey inputs or buttons, or plain paragraphs where tiles or cards should be.",
    "Keep any thinking under 120 words, then answer.",
    "Grades: A = matches the reasons nearly fully; B = good with small gaps; C = a designed page that is clearly rougher than the reference (several gaps); D = unstyled or barely styled: browser-default fonts, plain text where there should be tiles or cards, bare tables/inputs/links, no spacing system; F = broken or unusable layout (overlapping, clipped, unreadable). At most 5 gaps, most important first. Empty arrays when none.",
  ].join("\n");
}

export const VERDICT_SCHEMA = Object.freeze({ type: "object", properties: { grade: { type: "string", enum: ["A", "B", "C", "D", "F"] }, default_styling: { type: "boolean" }, matches: { type: "array", items: { type: "string" } }, gaps: { type: "array", items: { type: "string" } } }, required: ["grade", "default_styling", "matches", "gaps"] });

/**
 * The default asker: Ollama's native /api/chat (the vision base minus its /v1) with a JSON schema, so the answer is
 * the verdict and nothing else. qwen3-vl thinks before it answers and ignores think:false (seen 2026-12-28: 5-10k
 * characters of thinking, then the JSON), so the budget is wide; with a schema the content is still only the JSON.
 * Anything but a 200 falls back to the OpenAI-style route (`fallback`, page-eyes' visionAsk). Never throws.
 */
/** Why the last ollamaAskJson left the fast route (for the design-check log): e.g. "prefill: 500, 500" or "prefill: unparseable (B\",\"default…)". */
export let lastAskNote = "";
export async function ollamaAskJson(bytes, mime, question, { model, base, apiKey = "", timeoutMs = 300_000 } = {}, fallback = null) {
  const root = String(base || "").replace(/\/+$/, "").replace(/\/v1$/, "");
  const headers = { "Content-Type": "application/json", ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) };
  const user = { role: "user", content: question, images: [bytes.toString("base64")] };
  const post = (body) => fetch(`${root}/api/chat`, { method: "POST", headers, body: JSON.stringify({ model, stream: false, ...body }), signal: AbortSignal.timeout(timeoutMs) });
  lastAskNote = "";
  const why = [];
  try {
    // 1. The answer prefilled: no thinking phase, about 2s (qwen3-vl ignores think:false and otherwise thinks for 5-10k
    //    characters, running out of room on busy pages — seen 2026-12-28). Tried twice: while the coder model holds the
    //    GPU the first answer sometimes fails, and the slow route below costs two minutes and usually nothing (12-30).
    let res;
    for (let attempt = 0; attempt < 2; attempt++) {
      res = await post({ think: false, options: { num_predict: 2500, temperature: 0 }, messages: [user, { role: "assistant", content: '{"grade":"' }] }); // 2500: a long measured gap echoed back overran 1500 (12-30)
      if (res.ok) {
        const k = await res.json();
        const tail = String(k?.message?.content || "").trim();
        if (tail) { const full = tail.startsWith('{"grade":"') ? tail : `{"grade":"${tail}`; if (parseDesignVerdict(full)) return full; }
        why.push(`unparseable (${tail.replace(/\s+/g, " ").slice(0, 60)})`);
      } else why.push(String(res.status));
    }
    lastAskNote = `prefill: ${why.join(", ")}`;
    // 2. The schema route, with room to think.
    res = await post({ format: VERDICT_SCHEMA, options: { num_predict: 8000, temperature: 0 }, messages: [user] });
    if (res.ok) {
      const j = await res.json();
      const text = String(j?.message?.content || "").trim();
      if (text) return text;
    }
    if (typeof fallback !== "function") return `(the vision model answered ${res.status})`;
  } catch (e) {
    if (typeof fallback !== "function") return `(the vision model could not be reached: ${String(e?.name === "TimeoutError" ? "timed out" : e?.message || e).slice(0, 100)})`;
  }
  return fallback(bytes, mime, `${question}\nDo not think out loud: print the JSON object immediately.`, { model, base, apiKey, timeoutMs });
}

const tryParse = (s) => { try { return JSON.parse(s); } catch { return null; } };
/** The verdict out of whatever the vision model printed (prose, fences, extra braces). null when unreadable. */
export function parseDesignVerdict(text) {
  const raw = String(text || "");
  let v = null;
  let depth = 0, start = -1;
  for (let i = 0; i < raw.length && !v; i++) {
    const c = raw[i];
    if (c === "{") { if (depth === 0) start = i; depth++; }
    else if (c === "}") { depth--; if (depth === 0 && start >= 0) { const o = tryParse(raw.slice(start, i + 1)); if (o && typeof o === "object" && "grade" in o) v = o; } if (depth < 0) depth = 0; }
  }
  if (!v) return null;
  const grade = String(v.grade || "").trim().toUpperCase().slice(0, 1);
  if (!grade || !"ABCDF".includes(grade)) return null;
  const list = (x) => (Array.isArray(x) ? x.map((s) => String(s).replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 5) : []);
  const defaultStyling = v.default_styling === true;
  const gaps = list(v.gaps);
  // the model is lenient about unstyled pages (graded the browser-default test page C twice, 2026-12-28): the flag decides
  if (defaultStyling && "ABC".includes(grade)) { if (!gaps.some((g) => /default/i.test(g))) gaps.unshift("the page is in browser-default styling (default font, bare tables/links/inputs) — give it a type scale, cards and a spacing system like the reference"); return { grade: "D", matches: list(v.matches), gaps: gaps.slice(0, 5), defaultStyling }; }
  return { grade, matches: list(v.matches), gaps, defaultStyling };
}

const MEANING = { A: "matches the reference", B: "good, small gaps", C: "clearly rougher than the reference", D: "looks unfinished or default-styled", F: "broken or unusable layout" };

/** The DESIGN CHECK block for the look text. `v` null = not graded. */
export function formatDesignCheck(ref, v, { model = "", reason = "", pass = "first", firstGrade = "", dropped = [], grader = null, graderError = "" } = {}) {
  // the head stays on one line without nested parentheses: DESIGN_CHECK_RE reads it
  const head = `DESIGN CHECK vs reference "${ref.name}"${model || pass === "polish" ? ` (${[model, pass === "polish" ? `polish pass${grader ? ` by ${costLine(grader)}` : ""}` : ""].filter(Boolean).join("; ")})` : ""}`;
  if (!v) return `${head}: not graded${reason ? ` (${reason})` : ""}.`;
  const lines = [`${head}: grade ${v.grade} — ${MEANING[v.grade]}.`];
  if (pass === "polish" && firstGrade) {
    if (v.claims) lines.push(`First pass: ${firstGrade} with ${v.claims} gap${v.claims === 1 ? "" : "s"} claimed by the small model; the cloud critic checked ${v.claims === 1 ? "it" : "them"} against the picture and says ${v.grade}${v.gaps.length ? " and names:" : ": nothing left to fix."}`);
    else lines.push(v.upgraded ? `First pass: ${firstGrade} with no gap left after measurement; asked what separates this from an A, the critic said B but every gap it named is contradicted by the page's measurements — nothing nameable is left, so A.` : `First pass: ${firstGrade} with no gap left after measurement; asked what separates this from an A, the critic says ${v.grade}${v.gaps.length ? " and names:" : "."}`);
  }
  if (pass === "polish" && graderError) lines.push(`Cloud critic not used (${graderError.replace(/[()]/g, "")}); the local model answered the polish question.`);
  if (dropped.length) lines.push(`Dropped (contradicted by the page's own measurements, not to be fixed): ${dropped.join("; ")}.`);
  if (v.gaps.length) {
    lines.push("Gaps to fix (most important first):"); for (const g of v.gaps) lines.push(`- ${g}`);
    let hints = []; try { hints = patternHints(v.gaps); } catch { hints = []; }
    if (hints.length) lines.push(`Patterns that address them (design knowledge base): ${hints.join("; ")}.`);
  }
  if (v.matches.length) lines.push(`Already right: ${v.matches.join("; ")}.`);
  lines.push(
    /^[DF]$/.test(v.grade)
      ? `A ${v.grade} blocks delivery: fix the gaps for real, then look again.${ref.file ? ` To compare, look_at_page ${path.join(GALLERY_DIR, ref.file)} and press "Why this works".` : ""}`
      : v.grade === "B" && v.gaps.length
        ? `A B with gaps owes ONE polish round before delivery: check each gap against the page code, fix the real ones, look again (the aim is A; a B after that round is accepted). If you have already done that round for this page, deliver now: chasing the same gap again is waste. The Inspector sees this check.`
        : `Fix the gaps that are real before you deliver; the Inspector sees this check.${ref.file && v.grade === "C" ? ` To compare, look_at_page ${path.join(GALLERY_DIR, ref.file)}.` : ""}`,
    "The gaps come from a small vision model: check each one against the page code (and the screenshot) before changing anything; a gap that turns out wrong is dropped, not fixed. When you answer, state the grade and the reference by name.",
  );
  return lines.join("\n");
}

/** Read a DESIGN CHECK block back out of a tool result: { ref, grade, gaps } or null. */
export function parseDesignCheck(text) {
  const t = String(text || "");
  const m = DESIGN_CHECK_RE.exec(t);
  if (!m) return null;
  const after = t.slice(m.index + m[0].length);
  const gaps = [];
  const gi = after.indexOf("Gaps to fix");
  if (gi >= 0) for (const line of after.slice(gi).split("\n").slice(1)) { if (/^- /.test(line)) gaps.push(line.slice(2).trim()); else if (gaps.length) break; }
  return { ref: m[1], grade: m[2], gaps };
}

/**
 * Grade a screenshot (png Buffer) against its reference. The native Ollama JSON route answers; `ask(bytes, mime,
 * question, vision)` (page-eyes' visionAsk) is the fallback. Returns the DESIGN CHECK text, or "" when the check is
 * off or there is no vision model. Never throws.
 */
export async function designCheck(png, vision, { userText = "", pageText = "", title = "", device = "desktop", android = false, target = "", ask, env = process.env, dir = GALLERY_DIR, facts = null, grader } = {}) { // grader: tests pass the cloud critic (or null for none); undefined = the one set up in lib/design-grader.js
  try {
    if (!designEnabled(env) || !vision?.model || !png) return "";
    const ref = pickReference({ userText, pageText, title, android });
    const notes = referenceNotes(ref.id, dir);
    const asker = typeof ask === "function" ? ask : null;
    const t0 = Date.now();
    const answer = await ollamaAskJson(png, "image/png", designPrompt(ref, notes, { device, facts }), vision, asker);
    const first = parseDesignVerdict(answer);
    let { v, dropped } = reconcile(first, facts);
    let pass = "first";
    let g = null, graderError = ""; // the cloud critic's answer to the polish question (cost shown in the head), or why it did not answer
    const base = { at: new Date().toISOString(), target: String(target || ""), device, android, reference: ref.id, model: vision.model, request: String(userText || "").slice(0, 200), facts: facts?.confirmed || [] };
    logDesignCheck({ ...base, pass, ms: Date.now() - t0, grade: v ? v.grade : null, defaultStyling: v ? v.defaultStyling : null, gaps: v ? v.gaps : [], dropped, matches: v ? v.matches : [], raw: v ? undefined : String(answer || "").slice(0, 300), route: lastAskNote || undefined }, env);
    // The polish question. Local model only: after a B with no gap left (asking it about its own gaps is noise). With a
    // cloud critic (lib/design-grader.js): after EVERY B — it gets the small model's gaps as claims to confirm or dismiss,
    // and its verdict replaces them. One cloud call per look, never more.
    const cloud = grader !== undefined ? grader : graderEnabled(env) ? gradeWithCloud : null;
    if (v && v.grade === "B" && facts?.measured && polishEnabled(env) && (!v.gaps.length || cloud)) {
      const t1 = Date.now();
      const claims = v.gaps.slice();
      const q2 = polishPrompt(ref, notes, facts, { device, claims });
      let a2 = "";
      if (cloud) {
        const r = await cloud({ png, prompt: q2, note: `${device} ${String(target || "").slice(0, 120)}` });
        if (r && !r.error && r.text) { g = r; a2 = r.text; } else if (r?.error) graderError = r.error;
      }
      if (!a2 && !claims.length) a2 = await ollamaAskJson(png, "image/png", q2, vision, asker); // the local model answers only the no-gaps question
      const r2 = a2 ? reconcile(parseDesignVerdict(a2), facts) : { v: null, dropped: [] };
      // the critic's own rule: a B with no nameable gap is wrong. When every gap it named is contradicted by the page's measurements, nothing is left: A.
      const upgraded = !!(r2.v && r2.v.grade === "B" && !r2.v.gaps.length && r2.dropped.length);
      if (r2.v && /^[AB]$/.test(r2.v.grade)) {
        pass = "polish";
        v = { ...r2.v, grade: upgraded ? "A" : r2.v.grade, upgraded, claims: claims.length, matches: [...new Set([...(v.matches || []), ...(r2.v.matches || [])])].slice(0, 6) };
        dropped = [...dropped, ...r2.dropped];
      }
      logDesignCheck({ ...base, pass: "polish", ms: Date.now() - t1, firstGrade: first?.grade || null, claims, said: r2.v ? r2.v.grade : null, grade: v ? v.grade : null, upgraded, used: pass === "polish", gaps: r2.v ? r2.v.gaps : [], dropped: r2.dropped, matches: r2.v ? r2.v.matches : [], raw: r2.v ? undefined : String(a2 || "").slice(0, 300), grader: g ? { model: g.model, promptTokens: g.promptTokens, completionTokens: g.completionTokens, ms: g.ms, today: g.today } : null, graderError: graderError || undefined }, env);
    }
    return formatDesignCheck(ref, v, { model: vision.model, reason: v ? "" : String(answer || "no answer").replace(/\s+/g, " ").slice(0, 120), pass, firstGrade: first?.grade || "", dropped, grader: pass === "polish" ? g : null, graderError: pass === "polish" ? graderError : "" });
  } catch (e) {
    return `DESIGN CHECK: not graded (${String(e?.message || e).slice(0, 100)}).`;
  }
}
