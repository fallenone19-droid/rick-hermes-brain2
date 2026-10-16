/**
 * The plain-English card on every gate. Michael: "I don't understand most of what I'm approving."
 *
 * The Supervisor writes the card for a business owner with no programming background. This file is
 * the part that does NOT trust the writer:
 *   - classifyRiskFloor: a colour computed from what the change touches, so the model can raise the
 *     risk but never lower it below the floor.
 *   - findJargon / validatePlainCard: a card with unexplained developer words fails the gate.
 *   - renderPlainCardText: the text the phone app and the phone notification show.
 *
 * GREEN: internal or cosmetic; cannot touch money, the public or accounts.
 * AMBER: changes how Rick himself runs (his loop and core), or the approval screens themselves.
 * RED:   money, publishing or listing, accounts or keys, or anything the public sees.
 */

export type RiskColor = "GREEN" | "AMBER" | "RED";

export type PlainCard = {
  version: 1;
  what_it_does: string;
  why_it_matters: string;
  risk: RiskColor;
  risk_reason: string;
  what_changes: string;
  what_could_go_wrong: string;
  how_to_undo: string;
  /** RED only: the exact business effect, e.g. "Lists 3 coloring books on Amazon at $6.99 each". */
  business_effect: string | null;
  written_by: "supervisor" | "fixture";
  model: string | null;
};

/**
 * What makes a RED business effect real: an amount of money, OR an ACTION on something that matters. A page that merely
 * SHOWS accounts, customers, keys or prices is not RED (audit 577: the old check accepted the bare words "account(s)",
 * so "shows information about business accounts" passed). The action must be a verb that changes the world, and the thing
 * it acts on must follow within a few words.
 */
const RED_MONEY = /\$\s?\d/;
const RED_ACTION =
  /\b(publish(es|ed|ing)?|upload(s|ed|ing)?|post(s|ed|ing)?|send(s|ing)?|sent|e-?mail(s|ed|ing)?|message(s|d)?|charge[sd]?|charging|refund(s|ed|ing)?|sell(s|ing)?|sold|spend(s|ing)?|spent|bill(s|ed|ing)?|invoice[sd]?|pay(s|ing)?|paid|list(s|ed|ing)? (\d+ |[^.]{0,40}\b(on|to|in) (amazon|etsy|ebay|kdp|gumroad|shopify|tpt|youtube)\b)|log(s|ged)? (in|into)|sign(s|ed)? (in|into)|(change|changes|changed|changing|store|stores|stored|storing|save|saves|saved|reset|resets|rotate|rotates|delete|deletes|deleted|expose|exposes|exposed|share|shares|shared) [^.]{0,60}?)\b[^.]{0,80}?\b(money|payments?|prices?|prices|orders?|customers?|buyers?|subscribers?|prospects?|clients?|accounts?|log-?ins?|passwords?|keys?|tokens?|credentials?|listings?|store|shop|public(ly)?|website|site|inbox|mailbox)\b/i;

function hasRealRedEffect(effect: string): boolean {
  return RED_MONEY.test(effect) || RED_ACTION.test(effect);
}

const RANK: Record<RiskColor, number> = { GREEN: 0, AMBER: 1, RED: 2 };

export function maxRisk(a: RiskColor, b: RiskColor): RiskColor {
  return RANK[a] >= RANK[b] ? a : b;
}

export function isRiskColor(value: unknown): value is RiskColor {
  return value === "GREEN" || value === "AMBER" || value === "RED";
}

/** Files named in a unified diff. */
export function parseChangedFilesFromDiff(diff: string): string[] {
  const files = new Set<string>();
  for (const m of diff.matchAll(/^diff --git a\/(.+?) b\/(.+)$/gm)) files.add((m[2] || m[1] || "").trim());
  return [...files].filter(Boolean).sort().slice(0, 200);
}

type Rule = { risk: RiskColor; test: RegExp; why: string };

// First match per file decides that file; the whole change takes the highest colour.
const RULES: Rule[] = [
  // RED: money, publishing or listing, accounts and keys, the public
  { risk: "RED", test: /(^|\/)set-[a-z0-9-]*-key\.(ps1|mjs|js)$/i, why: "handles a login key" },
  { risk: "RED", test: /(^|\/)\.env(\.|$)|credentials|secrets?\./i, why: "handles keys or logins" },
  { risk: "RED", test: /(^|\/)control-center\/lib\/auth\.js$/i, why: "changes who can log in" },
  { risk: "RED", test: /rick-money|money-ledger|payments?|billing|stripe|paypal|invoice/i, why: "touches money" },
  { risk: "RED", test: /rick-books\/|kdp|amazon|etsy-(list|publish|upload)|listing|publish|rick-virtual-creator|rick-social|youtube-upload|rick-income-(publish|list)/i, why: "can publish or list something the public sees" },
  // AMBER: how Rick runs
  { risk: "AMBER", test: /^scripts\/(rick-loop-doctor|rick-watchdog-pass|rick-permanent-watchdog|rick-sentinel|sync-hermes|rick-canonical-sync|rick-post-approve-auto-sync|rick-post-land-drain|rick-gates-ref-poll)/, why: "changes how Rick's loop runs" },
  { risk: "AMBER", test: /^src\/lib\/(rick-loop-doctor|rick-discord-human-gate|rick-development-supervisor|rick-worker-orchestrator|rick-freeze|external-call)/, why: "changes how Rick's loop and approvals work" },
  { risk: "AMBER", test: /^control-center\/lib\/(app-api|discord-gate-inbox|approvals-inbox|kill-switch|loop-launch)\.js$/, why: "changes the approval screens or the stop switch" },
  { risk: "AMBER", test: /^android\/.*AndroidManifest\.xml$|build\.gradle/, why: "changes what the phone app is allowed to do" },
  { risk: "AMBER", test: /^(package\.json|package-lock\.json|tsconfig[^/]*\.json)$/, why: "changes the tools Rick is built with" },
  { risk: "AMBER", test: /^\.github\/|^\.cursor\/rules\//, why: "changes the rules the builders follow" },
];

const DOC_FILE = /\.(md|txt)$/i;
// Added code (not notes) that reads or writes a secret: a key, a token, a password, or the env file.
const SECRET_SIGNAL = /(API_KEY|_SECRET\b|SECRET_KEY|ACCESS_TOKEN|BOT_TOKEN|AUTH_TOKEN|\bPASSWORD\b|(^|[\s"'`/\\(])\.env\b)/;

/** Added lines per file in a unified diff. */
export function addedLinesByFile(diff: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  let current: string | null = null;
  for (const line of diff.split("\n")) {
    const header = /^diff --git a\/.+? b\/(.+)$/.exec(line);
    if (header) {
      current = header[1]!.trim();
      out.set(current, []);
    } else if (current && line.startsWith("+") && !line.startsWith("+++")) {
      out.get(current)!.push(line.slice(1));
    }
  }
  return out;
}

/** The lowest colour a change can have, judged only from what it touches (and, if the diff is given, what it adds). */
export function classifyRiskFloor(files: readonly string[], diff?: string): { risk: RiskColor; reasons: string[] } {
  let risk: RiskColor = "GREEN";
  const reasons = new Set<string>();
  if (diff) {
    for (const [file, added] of addedLinesByFile(diff)) {
      // Lessons are notes about past failures; they quote key names without handling any.
      if (DOC_FILE.test(file) || /^lessons\//.test(file) || /(^|\/)(test|tests|__tests__)\//.test(file) || /\.test\.[a-z]+$/.test(file)) continue;
      if (added.some((l) => SECRET_SIGNAL.test(l))) {
        risk = "RED";
        reasons.add("handles keys or logins");
      }
    }
  }
  for (const raw of files) {
    const file = raw.replace(/\\/g, "/");
    // Notes and documents never raise the colour by themselves.
    if (/\.(md|txt)$/i.test(file) && !/(^|\/)\.cursor\/rules\//.test(file)) continue;
    const rule = RULES.find((r) => r.test.test(file));
    if (!rule) continue;
    risk = maxRisk(risk, rule.risk);
    reasons.add(`${rule.why}`);
  }
  return { risk, reasons: [...reasons].slice(0, 4) };
}

// Developer words that must not appear unexplained. Rick's own names (loop, doctor, app, alerts) are fine.
export const JARGON_WORDS = [
  "api", "apis", "endpoint", "endpoints", "json", "yaml", "regex", "regexp", "refactor", "refactoring", "refactored",
  "repo", "repository", "commit", "commits", "branch", "branches", "rebase", "rebased", "sha", "hash", "checksum",
  "npm", "node", "typescript", "javascript", "kotlin", "powershell", "bash", "shell", "schema", "parser", "middleware",
  "dependency", "dependencies", "stdout", "stderr", "exit code", "null", "undefined", "boolean", "async", "callback",
  "cli", "sdk", "lint", "linter", "unit test", "unit tests", "smoke test", "smoke tests", "pull request", "pull requests",
  "pr", "diff", "patch", "hunk", "merge conflict", "git", "github", "lockfile", "symlink", "daemon", "pid", "mutex",
  "race condition", "payload", "oauth", "http", "https", "url", "uri", "stack trace", "function", "module", "variable",
  "script", "scripts", "config", "configs", "env", "backend", "frontend", "runtime", "boilerplate", "idempotent",
  "serialization", "deserialize", "mock", "stub", "fixture", "ci", "build pipeline", "docker", "container",
];

export const JARGON_REPLACEMENTS: Array<[string, string]> = [
  ["pull request / PR / merge", "a proposed change / put the change into Rick"],
  ["API / endpoint / JSON / URL", "the way two programs talk to each other / a web address"],
  ["script / module / function / config", "a small program / a part of Rick / a setting"],
  ["commit / branch / repo / git", "a saved version of Rick's code / a copy of the work"],
  ["test suite / unit tests / smoke test", "Rick's automatic checks"],
  ["timeout / retry", "gives up after a while / tries again"],
];

const JARGON_REGEXES: Array<{ re: RegExp; name: string }> = [
  { re: /\b[\w-]+\.(ts|tsx|js|mjs|mts|cjs|json|ps1|sh|kt|md|yml|yaml|css|html|py|xml|gradle|txt)\b/i, name: "a file name" },
  { re: /[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/, name: "a file path" },
  { re: /`/, name: "code in backticks" },
  { re: /\b[a-z]+_[a-z0-9_]+\b/, name: "a code name with underscores" },
  { re: /\b[a-z]+[A-Z][A-Za-z]+\b/, name: "a code name in camelCase" },
  { re: /\b[0-9a-f]{7,40}\b/, name: "a code hash" },
  { re: /\bdhg_[0-9a-f]+\b|\brt_[0-9a-f]+\b/i, name: "an internal ID" },
];

/** Developer words and code-looking text in a piece of writing. Empty = plain enough. */
export function findJargon(text: string): string[] {
  const found = new Set<string>();
  const lower = ` ${text.toLowerCase().replace(/[^a-z0-9 ]+/g, " ")} `;
  for (const word of JARGON_WORDS) {
    if (lower.includes(` ${word} `)) found.add(word);
  }
  // Brand names that look like code (iPhone, eBay) are fine.
  const scrubbed = text.replace(/\b(iPhone|iPad|iOS|macOS|eBay|eRank|iCloud|iMessage|PayPal|YouTube|TikTok|WhatsApp)\b/g, "brand");
  for (const { re, name } of JARGON_REGEXES) {
    if (re.test(scrubbed)) found.add(name);
  }
  return [...found].slice(0, 8);
}

const FIELDS: Array<{ key: keyof PlainCard; min: number; max: number; label: string }> = [
  { key: "what_it_does", min: 20, max: 300, label: "what it does" },
  { key: "why_it_matters", min: 15, max: 400, label: "why it matters" },
  { key: "risk_reason", min: 10, max: 300, label: "why this colour" },
  { key: "what_changes", min: 15, max: 400, label: "what changes for you" },
  { key: "what_could_go_wrong", min: 15, max: 400, label: "what could go wrong" },
  { key: "how_to_undo", min: 10, max: 300, label: "how to undo it" },
];

function pick(raw: Record<string, unknown>, snake: string, camel: string): unknown {
  return raw[snake] ?? raw[camel];
}

/**
 * True when the change (its description or the lines it adds) says it ships switched OFF. Such a change does
 * nothing until Michael turns it on, and the card must say so. Deterministic on purpose: the card writer
 * is not trusted to notice.
 */
export function detectShipsSwitchedOff(diff: string, description?: string): boolean {
  const phrase = /(ships?|shipped|stays?|is|are|comes?|default(s|ed)?( to)?)\s+(switched\s+|turned\s+)?off\b|switched off|off by default|disabled by default|nothing changes until you turn it on/i;
  if (description && phrase.test(description)) return true;
  // A lower-case `enabled = false` is usually a variable's starting state (`let enabled = false;` before something
  // turns it on), not a switch Michael can flip. It wrongly made PR 573 (switched ON) say it was switched off.
  // Only a settings-style value counts: `enabled: false`, `SOMETHING_ENABLED=0`, `ENABLED=false`.
  const flag = /(\benabled\b\s*:\s*(false|0)\b|_ENABLED\s*[:=]\s*["']?(0|false|off)\b|\bENABLED\s*=\s*["']?(0|false)\b)/;
  // Only real settings in code count. Words about "switched off" inside notes, data or tests (a lessons file,
  // a test fixture) describe something else and used to make a live change look switched off.
  for (const [file, lines] of addedLinesByFile(diff)) {
    if (DOC_FILE.test(file) || /\.(json|md|txt)$/i.test(file) || /(^|\/)(test|tests|__tests__)\//.test(file) || /\.test\.[a-z]+$/.test(file)) continue;
    if (lines.some((l) => flag.test(l))) return true;
  }
  return false;
}

/** Does the card say plainly that nothing changes until Michael turns it on? */
export function saysSwitchedOff(text: string): boolean {
  return /(switched|turned)\s+off|\boff by default\b|\bnot (yet )?(turned|switched) on\b|nothing (changes|happens|is different) until you (turn|switch)/i.test(text);
}

export type PlainCardValidation = { ok: true; card: PlainCard } | { ok: false; problems: string[] };

/**
 * Checks a card written by the Supervisor. `floor` is the lowest colour allowed; the card's colour is
 * raised to it if the writer said less. A card with developer jargon is rejected.
 */
export function validatePlainCard(
  raw: unknown,
  opts: { floor: RiskColor; floorReasons?: string[]; writtenBy?: "supervisor" | "fixture"; model?: string | null; shipsSwitchedOff?: boolean },
): PlainCardValidation {
  const problems: string[] = [];
  if (!raw || typeof raw !== "object") return { ok: false, problems: ["no card was written"] };
  const body = raw as Record<string, unknown>;
  const card: Record<string, unknown> = {};
  const camel = (s: string) => s.replace(/_([a-z])/g, (_m, c: string) => c.toUpperCase());
  for (const f of FIELDS) {
    const value = String(pick(body, f.key as string, camel(f.key as string)) ?? "").replace(/\s+/g, " ").trim();
    if (value.length < f.min) problems.push(`"${f.label}" is missing or too short`);
    else if (value.length > f.max) problems.push(`"${f.label}" is too long (max ${f.max} characters)`);
    card[f.key as string] = value;
  }
  const whatSentences = String(card.what_it_does || "").split(/[.!?]+\s/).filter((s) => s.trim()).length;
  if (whatSentences > 2) problems.push('"what it does" must be 1-2 sentences');
  const riskRaw = String(pick(body, "risk", "risk") ?? "").toUpperCase().trim();
  if (!isRiskColor(riskRaw)) problems.push("the risk colour must be GREEN, AMBER or RED");
  const risk = isRiskColor(riskRaw) ? maxRisk(riskRaw, opts.floor) : opts.floor;
  const effectRaw = String(pick(body, "business_effect", "businessEffect") ?? "").replace(/\s+/g, " ").trim();
  if (risk === "RED" && effectRaw.length < 15) problems.push("a RED card must state the exact business effect");
  if (effectRaw.length > 400) problems.push('"business effect" is too long');
  const business_effect = effectRaw.length >= 15 ? effectRaw : null;
  // The writer may raise a colour, but RED must be earned: unless the files already put it at RED, the business
  // effect has to name something that really is money, publishing or listing, an account, login or key, a message
  // to customers, or what the public sees. A page that merely SHOWS such things is not RED.
  if (risk === "RED" && opts.floor !== "RED" && !hasRealRedEffect(effectRaw)) {
    problems.push("the card says RED, but its business effect names no money, publishing or listing, account, login or key, customer message or public change. If this only changes wording, layout or internal behaviour, choose GREEN (AMBER if it changes how Rick runs)");
  }
  let risk_reason = String(card.risk_reason || "");
  if (isRiskColor(riskRaw) && RANK[opts.floor] > RANK[riskRaw] && opts.floorReasons?.length) {
    risk_reason = `${opts.floorReasons.join("; ")}.`;
  }

  const allText = [
    card.what_it_does, card.why_it_matters, risk_reason, card.what_changes, card.what_could_go_wrong, card.how_to_undo, business_effect,
  ].filter(Boolean).join(" \n ");
  const jargon = findJargon(allText);
  if (jargon.length) problems.push(`it uses developer words or code (${jargon.join(", ")}); say it in everyday language`);
  if (opts.shipsSwitchedOff && !saysSwitchedOff(`${card.what_it_does} ${card.what_changes}`)) {
    problems.push('this change ships switched OFF: "what it does" or "what changes" must say plainly that it ships switched off and nothing changes until Michael turns it on');
  }

  if (problems.length) return { ok: false, problems };
  return {
    ok: true,
    card: {
      version: 1,
      what_it_does: String(card.what_it_does),
      why_it_matters: String(card.why_it_matters),
      risk,
      risk_reason,
      what_changes: String(card.what_changes),
      what_could_go_wrong: String(card.what_could_go_wrong),
      how_to_undo: String(card.how_to_undo),
      business_effect,
      written_by: opts.writtenBy ?? "supervisor",
      model: opts.model ?? null,
    },
  };
}

export function riskWord(risk: RiskColor): string {
  return risk === "GREEN" ? "GREEN (safe, internal)" : risk === "AMBER" ? "AMBER (changes how Rick runs)" : "RED (money, public or accounts)";
}

/** The card as plain text for the phone app and notifications. No technical details here. */
export function renderPlainCardText(card: PlainCard): string {
  const lines = [
    `What it does: ${card.what_it_does}`,
    `Why it matters: ${card.why_it_matters}`,
    `Risk: ${riskWord(card.risk)}. ${card.risk_reason}`,
  ];
  if (card.business_effect) lines.push(`Business effect: ${card.business_effect}`);
  lines.push(`After you approve: ${card.what_changes}`);
  lines.push(`What could go wrong: ${card.what_could_go_wrong}`);
  lines.push(`How to undo it: ${card.how_to_undo}`);
  return lines.join("\n");
}

/** One short line for a push notification. */
export function renderPlainCardLine(card: PlainCard): string {
  const base = `[${card.risk}] ${card.what_it_does}`;
  return card.risk === "RED" && card.business_effect ? `${base} ${card.business_effect}` : base;
}

/** A deterministic card for tests and fixtures. Never used for a real gate. */
export function fixturePlainCard(floor: { risk: RiskColor; reasons: string[] }): PlainCard {
  return {
    version: 1,
    what_it_does: "Makes a small change to Rick for testing.",
    why_it_matters: "This is a test card, so nothing real depends on it.",
    risk: floor.risk,
    risk_reason: floor.reasons.length ? `${floor.reasons.join("; ")}.` : "It only changes internal test material.",
    what_changes: "Nothing changes for you after you approve this test.",
    what_could_go_wrong: "Nothing, because it is only a test.",
    how_to_undo: "Deny it, or ask Rick to undo the change.",
    business_effect: floor.risk === "RED" ? "A test card that never touches your money or accounts." : null,
    written_by: "fixture",
    model: null,
  };
}
