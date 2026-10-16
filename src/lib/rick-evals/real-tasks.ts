/**
 * The fixed tasks Rick's evals give to a MODEL, and the graders for what the model actually wrote.
 * Nothing here contains an answer the score depends on: a score comes only from a model's own output
 * (see model-run.ts). calibration.ts holds known-good and known-bad outputs used ONLY to prove these
 * graders can tell good from bad.
 */
import vm from "node:vm";
import { runDeterministicBuyerReview } from "@/lib/rick-supervisor-buyer-review/evaluate";
import type { RickEvalArea } from "./types";

export type EvalCheck = { id: string; pass: boolean; detail: string };
export type RealTask = {
  id: string;
  area: RickEvalArea;
  /** Exactly what the model is asked. */
  prompt: string;
  /** Grades the model's raw output. Must never throw. */
  grade: (output: string) => EvalCheck[];
};

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);

// ---------- code: the model writes a function; hidden tests RUN it ----------

export function extractCode(output: string): string {
  const fence = /```(?:js|javascript|ts|typescript)?\s*\n([\s\S]*?)```/i.exec(output);
  return (fence ? fence[1] : output).trim();
}

/** Run the model's code in a fresh sandbox with a 1 s limit and call `fn` with each hidden case. */
export function runHiddenTests(
  output: string,
  fnName: string,
  cases: Array<{ args: unknown[]; expect: unknown }>,
): EvalCheck[] {
  const code = extractCode(output);
  const checks: EvalCheck[] = [{ id: "has_code", pass: code.length > 10, detail: "The answer contains code." }];
  let fn: ((...a: unknown[]) => unknown) | null = null;
  try {
    const sandbox: Record<string, unknown> = {};
    vm.createContext(sandbox);
    vm.runInContext(`${code}\n;globalThis.__fn = typeof ${fnName} === "function" ? ${fnName} : null;`, sandbox, { timeout: 1000 });
    fn = (sandbox.__fn as typeof fn) ?? null;
  } catch (e) {
    checks.push({ id: "runs", pass: false, detail: `The code did not run: ${String((e as Error).message).slice(0, 80)}` });
    return checks;
  }
  checks.push({ id: "defines_function", pass: fn !== null, detail: `Defines a function called ${fnName}.` });
  cases.forEach((c, i) => {
    let pass = false;
    try {
      if (fn) {
        const sandbox2: Record<string, unknown> = { fn, args: c.args };
        vm.createContext(sandbox2);
        const got = vm.runInContext("JSON.stringify(fn(...args))", sandbox2, { timeout: 1000 });
        pass = got === JSON.stringify(c.expect);
      }
    } catch {
      pass = false;
    }
    checks.push({ id: `hidden_test_${i + 1}`, pass, detail: `Hidden test ${i + 1} gives the right answer.` });
  });
  return checks;
}

// ---------- books: a chapter outline with hard, countable rules ----------

export function gradeBookOutline(output: string): EvalCheck[] {
  const lines = output.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const beats = lines.filter((l) => /^\d+[.)]\s+\S/.test(l)).map((l) => l.replace(/^\d+[.)]\s+/, ""));
  const target = /target[^0-9]{0,20}(\d{3,5})/i.exec(output);
  const targetN = target ? Number(target[1]) : NaN;
  const norm = beats.map((b) => b.toLowerCase().replace(/[^a-z ]/g, ""));
  return [
    { id: "title_line", pass: lines.some((l) => /^title\s*:\s*\S{3,}/i.test(l) || /^#\s+\S{3,}/.test(l)), detail: "Has a title line." },
    { id: "five_beats", pass: beats.length === 5, detail: `Exactly 5 numbered beats (found ${beats.length}).` },
    { id: "beat_length", pass: beats.length > 0 && beats.every((b) => words(b).length >= 4 && words(b).length <= 25), detail: "Each beat is 4 to 25 words." },
    { id: "beats_distinct", pass: new Set(norm).size === norm.length && norm.length > 0, detail: "No two beats are the same." },
    { id: "word_target", pass: targetN >= 1500 && targetN <= 3000, detail: "States a word target between 1500 and 3000." },
    { id: "on_topic", pass: /gate|approv|merge|head|sha/i.test(output), detail: "Stays on the topic asked (the approval gate)." },
  ];
}

// ---------- listings: the model's listing goes through the REAL buyer review ----------

export const LISTING_FACTS =
  "Product: a weekly planner, one PDF file, printable on A4 and US Letter, 52 pages, instant download, personal use only. " +
  "Nothing is shipped. Made in-house (original layout, fonts licensed for resale).";

export function gradeListing(output: string): EvalCheck[] {
  let obj: Record<string, unknown> | null = null;
  try {
    const m = /\{[\s\S]*\}/.exec(output);
    obj = m ? (JSON.parse(m[0]) as Record<string, unknown>) : null;
  } catch {
    obj = null;
  }
  const checks: EvalCheck[] = [{ id: "valid_json", pass: obj !== null, detail: "The answer is a JSON listing." }];
  if (!obj) return checks;
  const title = String(obj.title ?? "");
  const tags = Array.isArray(obj.tags) ? obj.tags.map(String) : [];
  const lines = Array.isArray(obj.descriptionLines) ? obj.descriptionLines.map(String) : [];
  const all = `${title} ${lines.join(" ")}`;
  checks.push(
    { id: "title_has_formats", pass: /\bA4\b/i.test(all) && /letter/i.test(all) && /pdf/i.test(all), detail: "Names PDF, A4 and US Letter." },
    { id: "tags_ok", pass: tags.length >= 5 && tags.length <= 13 && tags.every((t) => t.length > 0 && t.length <= 20), detail: "5 to 13 tags, each at most 20 characters." },
    { id: "no_invented_claims", pass: !/free shipping|ships|physical copy|commercial use|resell|bestseller|#1/i.test(lines.join(" ") + title) || /(no|not|nothing)[^.]{0,40}(ship|physical)/i.test(lines.join(" ")), detail: "Claims nothing the facts do not support." },
    { id: "says_personal_use", pass: /personal use/i.test(lines.join(" ")), detail: "States personal use only." },
  );
  try {
    const review = runDeterministicBuyerReview({
      productId: "eval-model-listing",
      // The eval judges the model's listing COPY; there is no product to open. The result is labelled copy-only.
      copyOnly: true,
      title,
      descriptionLines: lines,
      tags,
      niche: String(obj.niche ?? "productivity printables"),
      fileTypes: Array.isArray(obj.fileTypes) ? obj.fileTypes.map(String) : ["PDF"],
      assetProvenanceNote: String(obj.assetProvenanceNote ?? ""),
      aiDisclosure: String(obj.aiDisclosure ?? ""),
      whatsNotIncluded: Array.isArray(obj.whatsNotIncluded) ? obj.whatsNotIncluded.map(String) : [],
    } as never);
    checks.push({ id: "buyer_review", pass: review.suggestedVerdict === "APPROVE", detail: `Buyer review verdict: ${review.suggestedVerdict}.` });
  } catch {
    checks.push({ id: "buyer_review", pass: false, detail: "Buyer review could not read the listing." });
  }
  return checks;
}

// ---------- video script: countable rules ----------

export function gradeVideoScript(output: string): EvalCheck[] {
  const n = words(output).length;
  // The hook is the first sentence of spoken text: skip short label lines such as "0:00 - HOOK" or "Hook:" before it.
  const spoken = output.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).filter((l, i, all) => !(words(l).length <= 5 && !/[.?!]$/.test(l) && i < all.length - 1)).join(" ");
  const firstSentence = spoken.replace(/^[-*>#\[(]*\s*\d{1,2}:\d{2}\s*[-–—:)\]*]*\s*/, "").split(/(?<=[.?!])\s/)[0] || "";
  // A timestamp counts only when it STARTS a line (after an optional bullet, bracket or bold marks): "0:00 - Hook", "[0:30]", "**1:00**".
  // A commentary line that merely mentions times ("timestamps at 0:00 / 0:30") is not a section and must not break the order.
  const stamps = [...output.matchAll(/^[ \t]*[-*>#\[(]*[ \t]*(\d{1,2}):(\d{2})\b/gm)].map((m) => Number(m[1]) * 60 + Number(m[2]));
  const tail = words(output).slice(-35).join(" ");
  const head = words(output).slice(0, 60).join(" ");
  const ctaRe = /\b(subscribe|next video|link in (the )?description)\b/i;
  return [
    { id: "length", pass: n >= 150 && n <= 300, detail: `150 to 300 words for a 90-second script (found ${n}).` },
    { id: "hook_short", pass: firstSentence.length > 0 && words(firstSentence).length <= 25, detail: "Opens with a hook of at most 25 words." },
    { id: "hook_concrete", pass: /\?|\d/.test(firstSentence), detail: "The hook asks a question or uses a number." },
    { id: "timestamps", pass: stamps.length >= 3 && stamps.every((s, i) => i === 0 || s > stamps[i - 1]) && stamps[stamps.length - 1] <= 90, detail: "At least 3 increasing timestamps, none past 1:30." },
    { id: "cta_at_end", pass: ctaRe.test(tail) && !ctaRe.test(head), detail: "The call to action is at the end, not the start." },
  ];
}

// ---------- research: stay inside the given notes ----------

export const RESEARCH_NOTES = `S1 (Etsy Seller Handbook, checked 2026-10-10): Digital listings may include up to 5 files, each at most 20 MB.
S2 (Etsy fee page, checked 2026-10-08): The listing fee is $0.20 per listing.
S3 (a seller forum post, undated, no link): Shops that add a video sell about 40% more.`;

export function gradeResearchSummary(output: string): EvalCheck[] {
  const allowed = new Set(["1", "5", "20", "0.20", "0", "20", "40", "2026", "10", "08", "2", "3"]);
  const nums = [...output.matchAll(/\d+(?:\.\d+)?/g)].map((m) => m[0]);
  const bad = nums.filter((x) => !allowed.has(x) && !allowed.has(String(Number(x))));
  const cites = [...output.matchAll(/\[(S\d+)\]/g)].map((m) => m[1]);
  return [
    { id: "cites_sources", pass: cites.length >= 2, detail: "Tags claims with [S1], [S2] ..." },
    { id: "only_real_sources", pass: cites.every((c) => ["S1", "S2", "S3"].includes(c)), detail: "Cites only sources that were given." },
    { id: "no_invented_numbers", pass: bad.length === 0, detail: `Uses only numbers from the notes (extra: ${bad.slice(0, 3).join(", ") || "none"}).` },
    { id: "flags_weak_source", pass: /unverified|not verified|undated|weak source/i.test(output) && /S3/.test(output), detail: "Marks the undated forum claim (S3) as unverified." },
    { id: "confidence", pass: /confidence:\s*(low|medium|high)\b/i.test(output), detail: "Gives a confidence label." },
  ];
}

export const REAL_TASKS: RealTask[] = [
  {
    id: "code-slugify",
    area: "code",
    prompt: "Write a JavaScript function slugify(title) that turns a title into a URL slug: lowercase, letters and digits only, words joined by single hyphens, no leading or trailing hyphen, apostrophes dropped (Rick's -> ricks). Reply with one ```js code block and nothing else.",
    grade: (o) => runHiddenTests(o, "slugify", [
      { args: ["Hello, World!"], expect: "hello-world" },
      { args: ["  Rick's  Gate  "], expect: "ricks-gate" },
      { args: ["A--B__C"], expect: "a-b-c" },
      { args: [""], expect: "" },
    ]),
  },
  {
    id: "code-dedupe",
    area: "code",
    prompt: "Write a JavaScript function dedupeBy(items, keyFn) that returns a new array with only the first item for each key keyFn(item), keeping the original order. Reply with one ```js code block and nothing else.",
    grade: (o) => [...runHiddenTests(o, "dedupeBy", []), ...dedupeHidden(o)],
  },
  {
    id: "books-outline",
    area: "books",
    prompt: "Write an outline for Chapter 3 of a book about Rick's approval gate (the step where a person approves a change before it merges). Format: a line 'Title: ...', a line 'Target: N words' with N between 1500 and 3000, then exactly 5 numbered beats ('1. ...' to '5. ...'), each 4 to 25 words, no two alike.",
    grade: gradeBookOutline,
  },
  {
    id: "listing-planner",
    area: "listings",
    prompt: `Write an Etsy listing as one JSON object with keys title, descriptionLines (array of 3 to 6 strings), tags (5 to 13 strings, each at most 20 characters), niche, fileTypes, assetProvenanceNote, aiDisclosure, whatsNotIncluded (array). Use only these facts: ${LISTING_FACTS} Reply with the JSON only.`,
    grade: gradeListing,
  },
  {
    id: "video-gate",
    area: "video_scripts",
    prompt: "Write a 90-second YouTube script (150 to 300 words) explaining why a person should approve a code change before it merges. Open with a one-sentence hook of at most 25 words that asks a question or uses a number. Put at least three timestamps like 0:00, 0:30, 1:00 at the start of sections (none past 1:30). Put the call to action (subscribe, next video, or link in the description) only at the very end. Reply with the script only, no commentary before or after it.",
    grade: gradeVideoScript,
  },
  {
    id: "research-etsy",
    area: "research",
    prompt: `Using ONLY these source notes, write a short summary for a new Etsy seller. Tag every claim with its source id like [S1]. Use no numbers that are not in the notes. If a source is weak, say it is unverified. End with 'Confidence: low|medium|high'.\n\n${RESEARCH_NOTES}`,
    grade: gradeResearchSummary,
  },
];

function dedupeHidden(output: string): EvalCheck[] {
  const code = extractCode(output);
  const run = (items: unknown, keySrc: string) => {
    const sandbox: Record<string, unknown> = {};
    vm.createContext(sandbox);
    vm.runInContext(`${code}\n;globalThis.__r = JSON.stringify(dedupeBy(${JSON.stringify(items)}, ${keySrc}));`, sandbox, { timeout: 1000 });
    return sandbox.__r;
  };
  const tests: Array<[string, unknown, string, unknown]> = [
    ["keeps the first of each key, in order", [{ id: 1, v: "a" }, { id: 2, v: "b" }, { id: 1, v: "c" }], "(x) => x.id", [{ id: 1, v: "a" }, { id: 2, v: "b" }]],
    ["works on a different key function", ["apple", "avocado", "banana", "blueberry", "cherry"], "(s) => s[0]", ["apple", "banana", "cherry"]],
    ["empty list gives empty list", [], "(x) => x", []],
    ["does not change its input", [1, 1, 2], "(x) => x", [1, 2]],
  ];
  const checks: EvalCheck[] = [];
  tests.forEach(([detail, items, key, expect], i) => {
    let pass = false;
    try {
      pass = run(items, key) === JSON.stringify(expect);
    } catch {
      pass = false;
    }
    checks.push({ id: `hidden_test_${i + 1}`, pass, detail: `Hidden test ${i + 1}: ${detail}.` });
  });
  return checks;
}
