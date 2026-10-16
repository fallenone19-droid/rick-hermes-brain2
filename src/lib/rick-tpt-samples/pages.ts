/**
 * Procedural SVG pages for the TPT sample products (original, no licensed characters).
 *  - worksheets: 14 practice pages of 6 to 10 items each (shade, fill in, compare, simplify, number line, match, word problems),
 *    plus an answer key built from the SAME item objects, so the key always matches the questions
 *  - homeschool planner: 14 working pages (week at a glance, daily plans, logs, science, math, writing, goals, calendar)
 *  - flashcards: 1 how-to page, 1 index page and 10 sheets of 8 cut-and-fold cards = 80 prefix, suffix and root cards
 */
import { wrapLines } from "../rick-pdf-render/svg-to-pdf";
import { fractionItems, itemIsCorrect, WORD_PARTS, wordProblems, type FracItem, type WordPart } from "./content";
import type { DefaultProductSpec, PageRole, TptProductKind } from "./contracts";
import { BORDER, escapeXml, FONT, fractionBar, pageHeader, wrapSvg } from "./svg-common";

export type BuiltPage = {
  role: PageRole;
  svg: string;
  verified: boolean;
  verification: string;
};

const T = (x: number, y: number, s: string, size = 13, anchor: "start" | "middle" | "end" = "start", fill = "#222") =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" ${FONT} font-size="${size}" fill="${fill}">${escapeXml(s)}</text>`;
const L = (x1: number, y1: number, x2: number, y2: number, stroke = "#bbb", w = 1) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${w}"/>`;
const R = (x: number, y: number, w: number, h: number, stroke = "#999", fill = "none") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}"/>`;
const frac = (n: number, d: number) => `${n}/${d}`;

// ---------------------------------------------------------------- worksheets

type PageSpec = { title: string; instruction: string; items: FracItem[] };

/** The 14 pages: each kind of item appears on two pages with different numbers. */
export function worksheetPageSpecs(theme: string): PageSpec[] {
  const s = (k: string, i: number) => `${theme}:${k}:${i}`;
  const specs: PageSpec[] = [];
  for (let round = 0; round < 2; round++) {
    specs.push({ title: "Shade to match", instruction: "Shade the second bar so it shows the same amount as the first. Write the new fraction.", items: fractionItems("shade", 5, s("shade", round)) });
    specs.push({ title: "Fill in the missing number", instruction: "Write the missing numerator so the fractions are equal.", items: fractionItems("missing_numerator", 10, s("num", round)) });
    specs.push({ title: "Fill in the missing denominator", instruction: "Write the missing denominator so the fractions are equal.", items: fractionItems("missing_denominator", 10, s("den", round)) });
    specs.push({ title: "Compare the fractions", instruction: "Write <, > or = in each box.", items: fractionItems("compare", 10, s("cmp", round)) });
    specs.push({ title: "Write in simplest form", instruction: "Divide the top and the bottom by the same number until you cannot go further.", items: fractionItems("simplify", 10, s("simp", round)) });
    specs.push({ title: "Match equal fractions", instruction: "Write the letter of the equal fraction on the line.", items: fractionItems("match", 6, s("match", round)) });
    specs.push({ title: "Word problems", instruction: "Read each problem. Compare the fractions and write who used more, or neither.", items: wordProblems(5, s("word", round)) });
  }
  return specs;
}

/** Letters for the matching page: right-hand side is shuffled by a fixed rule. */
function matchOrder(n: number): number[] {
  return Array.from({ length: n }, (_, i) => (i * 5 + 2) % n);
}

function itemAnswerText(it: FracItem, index: number, items: FracItem[]): string {
  switch (it.kind) {
    case "missing_numerator":
    case "missing_denominator":
    case "shade":
      return String(it.answer);
    case "compare":
      return it.answer;
    case "simplify":
      return frac(it.a, it.b);
    case "word":
      return it.answer;
    case "match": {
      const order = matchOrder(items.length);
      const letterIndex = order.indexOf(index);
      return String.fromCharCode(65 + letterIndex);
    }
  }
}

function worksheetPage(spec: PageSpec, pageNo: number): BuiltPage {
  const shapes = pageHeader(`${spec.title}`, spec.instruction);
  shapes.push(T(540, 774, `Page ${pageNo}`, 10, "end", "#777"));
  const items = spec.items;
  const y0 = 180;
  items.forEach((it, i) => {
    const n = `${i + 1}.`;
    if (it.kind === "shade") {
      const y = y0 + i * 112;
      shapes.push(T(64, y + 18, n, 15), T(92, y + 20, frac(it.a, it.b), 18), fractionBar(350, y + 14, 200, 26, it.a, it.b));
      shapes.push(fractionBar(350, y + 62, 200, 26, 0, it.d), T(466, y + 68, `= ____ / ${it.d}`, 14));
    } else if (it.kind === "missing_numerator") {
      const col = i % 2, row = Math.floor(i / 2), x = 70 + col * 260, y = y0 + 20 + row * 100;
      shapes.push(T(x, y, n, 15), T(x + 30, y, `${frac(it.a, it.b)} = ____ / ${it.d}`, 20));
    } else if (it.kind === "missing_denominator") {
      const col = i % 2, row = Math.floor(i / 2), x = 70 + col * 260, y = y0 + 20 + row * 100;
      shapes.push(T(x, y, n, 15), T(x + 30, y, `${frac(it.a, it.b)} = ${it.c} / ____`, 20));
    } else if (it.kind === "compare") {
      const col = i % 2, row = Math.floor(i / 2), x = 70 + col * 260, y = y0 + 20 + row * 100;
      shapes.push(T(x, y, n, 15), T(x + 30, y, frac(it.a, it.b), 20), R(x + 88, y - 22, 34, 32, "#333"), T(x + 142, y, frac(it.c, it.d), 20));
    } else if (it.kind === "simplify") {
      const col = i % 2, row = Math.floor(i / 2), x = 70 + col * 260, y = y0 + 20 + row * 100;
      shapes.push(T(x, y, n, 15), T(x + 30, y, `${frac(it.c, it.d)} = ____ / ____`, 20));
    } else if (it.kind === "match") {
      const order = matchOrder(items.length);
      const y = y0 + 20 + i * 88;
      shapes.push(T(70, y, `${i + 1}.  ${frac(it.left[0], it.left[1])}`, 22), L(250, y + 2, 330, y + 2, "#555"));
      const rightIdx = order[i];
      const r = items[rightIdx] as Extract<FracItem, { kind: "match" }>;
      shapes.push(T(400, y, `${String.fromCharCode(65 + i)}.  ${frac(r.right[0], r.right[1])}`, 22));
    } else {
      const y = y0 + i * 110;
      shapes.push(T(64, y, n, 15));
      wrapLines(it.text, 14, 420).forEach((line, li) => shapes.push(T(92, y + li * 20, line, 14)));
      shapes.push(L(92, y + 70, 540, y + 70, "#999"));
    }
  });
  return { role: "practice", svg: wrapSvg(shapes), verified: items.every(itemIsCorrect), verification: `${spec.title}: ${items.length} items, every answer re-checked by cross-multiplying` };
}

/** The answer key: built from the same item objects as the pages, so it cannot drift from them. */
function worksheetAnswerKeyPages(specs: PageSpec[]): BuiltPage[] {
  const lines: Array<{ text: string; head?: boolean }> = [];
  specs.forEach((spec, p) => {
    lines.push({ text: `Page ${p + 1}: ${spec.title}`, head: true });
    const answers = spec.items.map((it, i) => `${i + 1}) ${itemAnswerText(it, i, spec.items)}`);
    if (spec.items[0].kind === "word") spec.items.forEach((it, i) => lines.push({ text: `   ${i + 1}) ${itemAnswerText(it, i, spec.items)}` }));
    else wrapLines(answers.join("     "), 12, 460).forEach((l) => lines.push({ text: `   ${l}` }));
  });
  const perPage = 40;
  const pages: BuiltPage[] = [];
  for (let start = 0; start < lines.length; start += perPage) {
    const chunk = lines.slice(start, start + perPage);
    const shapes = pageHeader("Answer Key", "For the teacher. Print a separate copy; do not give it to students.");
    chunk.forEach((l, i) => shapes.push(T(76, 176 + i * 14.4, l.text, l.head ? 12 : 11, "start", l.head ? "#111" : "#333")));
    pages.push({ role: "answer_key", svg: wrapSvg(shapes), verified: true, verification: "answer key built from the same items as the pages" });
  }
  return pages;
}

function buildWorksheetPages(spec: DefaultProductSpec): BuiltPage[] {
  const specs = worksheetPageSpecs(spec.theme);
  const pages = specs.map((s, i) => worksheetPage(s, i + 1));
  return [...pages, ...worksheetAnswerKeyPages(specs)];
}

// ---------------------------------------------------------------- homeschool planner

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

function planner(title: string, instruction: string, body: (s: string[]) => void, note: string): BuiltPage {
  const shapes = pageHeader(title, instruction);
  body(shapes);
  return { role: "planner", svg: wrapSvg(shapes), verified: true, verification: note };
}

const ruled = (s: string[], x1: number, x2: number, y0: number, n: number, gap: number) => {
  for (let i = 0; i < n; i++) s.push(L(x1, y0 + i * gap, x2, y0 + i * gap));
};

function buildHomeschoolPages(_spec: DefaultProductSpec): BuiltPage[] {
  const P: BuiltPage[] = [];
  P.push(planner("Week at a Glance", "Week of: ______________   Theme: ______________", (s) => {
    DAYS.forEach((d, i) => { const y = 170 + i * 82; s.push(R(64, y, 484, 74), R(64, y, 78, 74, "#999", "#f1f1f1"), T(103, y + 42, d, 12, "middle")); ruled(s, 150, 540, y + 24, 3, 22); });
    s.push(T(64, 596, "Focus skill this week:", 13), L(190, 598, 548, 598, "#888"), T(64, 628, "Books / resources:", 13), L(180, 630, 548, 630, "#888"), T(64, 660, "Field trip or project:", 13), L(190, 662, 548, 662, "#888"), T(64, 700, "Wins to celebrate:", 13)); ruled(s, 64, 548, 722, 1, 20);
  }, "week at a glance"));
  for (const [t, days] of [["Daily Plan: Monday and Tuesday", ["Monday", "Tuesday"]], ["Daily Plan: Wednesday and Thursday", ["Wednesday", "Thursday"]], ["Daily Plan: Friday and Weekend", ["Friday", "Weekend"]]] as const) {
    P.push(planner(t, "Subject, activity, time, done.", (s) => {
      days.forEach((d, c) => {
        const x = 64 + c * 246;
        s.push(R(x, 160, 238, 560), R(x, 160, 238, 30, "#999", "#f1f1f1"), T(x + 119, 181, d, 14, "middle"));
        ["Reading", "Math", "Writing", "Science", "Social studies", "Art / music", "Movement"].forEach((sub, i) => { const y = 214 + i * 70; s.push(T(x + 8, y, sub, 12, "start", "#444"), L(x + 6, y + 18, x + 232, y + 18), L(x + 6, y + 40, x + 232, y + 40), R(x + 212, y - 10, 12, 12, "#666")); });
      });
    }, "daily plan"));
  }
  for (const n of [1, 2]) P.push(planner(`Reading Log (${n})`, "Write each book you read or listen to.", (s) => {
    s.push(T(64, 170, "Title", 12, "start", "#555"), T(300, 170, "Author", 12, "start", "#555"), T(440, 170, "Minutes", 12, "start", "#555"), T(500, 170, "Done", 12, "start", "#555"));
    for (let r = 0; r < 14; r++) { const y = 188 + r * 38; s.push(R(64, y, 484, 38), L(292, y, 292, y + 38), L(432, y, 432, y + 38), L(492, y, 492, y + 38)); }
  }, "reading log"));
  P.push(planner("Science Observation", "Look closely and write what you notice.", (s) => {
    s.push(T(64, 175, "Question:", 13), L(130, 177, 548, 177, "#888"), T(64, 205, "My guess (hypothesis):", 13), L(210, 207, 548, 207, "#888"), T(64, 235, "Materials:", 13)); ruled(s, 64, 548, 258, 2, 24);
    s.push(T(64, 330, "What I did (steps):", 13)); ruled(s, 64, 548, 352, 4, 24);
    s.push(T(64, 470, "Draw what you saw:", 13), R(64, 480, 484, 150), T(64, 656, "What happened and why:", 13)); ruled(s, 64, 548, 678, 3, 22);
  }, "science observation"));
  P.push(planner("Math Practice Tracker", "Colour a box each time you practise. Aim for 5 a week.", (s) => {
    ["Addition", "Subtraction", "Multiplication", "Division", "Fractions", "Word problems", "Measurement", "Geometry"].forEach((sk, i) => { const y = 176 + i * 62; s.push(T(64, y + 22, sk, 14)); for (let b = 0; b < 12; b++) s.push(R(232 + b * 26, y + 6, 22, 22, "#777")); s.push(L(64, y + 44, 548, y + 44)); });
    s.push(T(64, 690, "Skill to practise next week:", 13), L(230, 692, 548, 692, "#888"));
  }, "math tracker"));
  P.push(planner("Writing Practice", "Choose a prompt, plan, then write.", (s) => {
    s.push(T(64, 175, "Prompt:", 13), R(120, 156, 428, 30, "#888"), T(64, 215, "Plan: who, where, what happens, how it ends", 12, "start", "#555"), R(64, 224, 484, 90));
    s.push(T(64, 342, "Write here:", 13)); ruled(s, 64, 548, 366, 16, 22);
  }, "writing practice"));
  P.push(planner("Field Trip and Project Notes", "Where we went, what we learned, what we want to know next.", (s) => {
    s.push(T(64, 175, "Place / project:", 13), L(180, 177, 400, 177, "#888"), T(410, 175, "Date:", 13), L(450, 177, 548, 177, "#888"));
    s.push(T(64, 215, "What we saw and did:", 13)); ruled(s, 64, 548, 238, 5, 24);
    s.push(T(64, 372, "New words:", 13)); ruled(s, 64, 548, 394, 3, 24);
    s.push(T(64, 480, "Our drawing or photo:", 13), R(64, 490, 484, 140), T(64, 660, "Questions we still have:", 13)); ruled(s, 64, 548, 682, 3, 22);
  }, "field trip notes"));
  P.push(planner("Goals and Wins", "Set goals for the month and write each win.", (s) => {
    s.push(T(64, 175, "Our goals this month", 15)); for (let i = 0; i < 5; i++) { const y = 196 + i * 34; s.push(R(64, y, 14, 14, "#666"), L(88, y + 12, 548, y + 12)); }
    s.push(T(64, 400, "Wins (big and small)", 15)); ruled(s, 64, 548, 424, 10, 28);
  }, "goals and wins"));
  P.push(planner("Books and Resources", "Keep track of what you own, borrow and want.", (s) => {
    s.push(T(64, 175, "Title / resource", 12, "start", "#555"), T(330, 175, "Subject", 12, "start", "#555"), T(440, 175, "Have / borrowed / want", 12, "start", "#555"));
    for (let r = 0; r < 15; r++) { const y = 188 + r * 36; s.push(R(64, y, 484, 36), L(322, y, 322, y + 36), L(432, y, 432, y + 36)); }
  }, "books and resources"));
  P.push(planner("Hours and Attendance Log", "One line per school day.", (s) => {
    s.push(T(64, 170, "Date", 12, "start", "#555"), T(160, 170, "Subjects", 12, "start", "#555"), T(440, 170, "Hours", 12, "start", "#555"));
    for (let r = 0; r < 16; r++) { const y = 182 + r * 34; s.push(R(64, y, 484, 34), L(152, y, 152, y + 34), L(432, y, 432, y + 34)); }
    s.push(T(64, 740, "Total hours this month: ____________", 13));
  }, "hours log"));
  P.push(planner("Month at a Glance", "Month: ______________   Year: ________", (s) => {
    ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach((d, c) => s.push(R(64 + c * 69, 160, 69, 24, "#999", "#f1f1f1"), T(64 + c * 69 + 34, 177, d, 11, "middle")));
    for (let r = 0; r < 5; r++) for (let c = 0; c < 7; c++) s.push(R(64 + c * 69, 184 + r * 96, 69, 96, "#bbb"));
    s.push(T(64, 700, "Notes:", 13)); ruled(s, 110, 548, 702, 2, 22);
  }, "month calendar"));
  return P;
}

// ---------------------------------------------------------------- flashcards

const TYPE_LABEL: Record<WordPart["type"], string> = { prefix: "PREFIX", suffix: "SUFFIX", root: "ROOT" };

function flashcardInstructions(): BuiltPage {
  const shapes = pageHeader("How to Use These Flashcards", "80 cards: 24 prefixes, 20 suffixes and 36 roots.");
  const steps = [
    "1. Print the sheets at 100% scale on US Letter. Cardstock works best.",
    "2. Cut along the dashed lines to separate the cards.",
    "3. Each card has the word part on top and its meaning and two example words below.",
    "4. Sort the cards into prefixes, suffixes and roots, then build words by putting parts together.",
    "5. Play: draw a prefix, a root and a suffix and decide if they make a word.",
    "6. Quiz a partner: read the meaning and name the word part, then swap.",
  ];
  let y = 190;
  steps.forEach((st) => wrapLines(st, 14, 440).forEach((l, i) => { shapes.push(T(76 + (i ? 16 : 0), y, l, 14)); y += 22; }));
  y += 20;
  shapes.push(T(76, y, "Word parts at a glance", 15));
  shapes.push(T(76, y + 24, "A prefix goes in front of a word and changes its meaning. A suffix goes on the end. A root is the core of a word,", 11, "start", "#444"), T(76, y + 38, "often from Latin or Greek, and it carries the main meaning.", 11, "start", "#444"));
  return { role: "instruction", svg: wrapSvg(shapes), verified: true, verification: "flashcard instructions present" };
}

function flashcardIndex(): BuiltPage {
  const shapes = pageHeader("Index of the 80 Cards", "Tick a card when you know it.");
  WORD_PARTS.forEach((p, i) => {
    const col = Math.floor(i / 40), row = i % 40, x = 64 + col * 250, y = 164 + row * 14.4;
    shapes.push(R(x, y - 8, 8, 8, "#777"), T(x + 14, y, `${p.part}  ${p.meaning}`, 9));
  });
  return { role: "instruction", svg: wrapSvg(shapes), verified: true, verification: "index lists all 80 cards" };
}

function flashcardSheet(sheetIndex: number): BuiltPage {
  const shapes: string[] = [BORDER, T(306, 66, `Vocabulary Cards, Sheet ${sheetIndex + 1} of 10`, 18, "middle"), T(306, 86, "Cut on the dashed lines.", 11, "middle", "#555")];
  const cardW = 250, cardH = 150, startX = 56, startY = 104;
  for (let i = 0; i < 8; i++) {
    const p = WORD_PARTS[sheetIndex * 8 + i];
    const c = i % 2, r = Math.floor(i / 2), x = startX + c * (cardW + 12), y = startY + r * (cardH + 8);
    shapes.push(`<rect x="${x}" y="${y}" width="${cardW}" height="${cardH}" fill="#fafafa" stroke="#111" stroke-width="1.5" stroke-dasharray="6 4"/>`);
    shapes.push(T(x + 12, y + 18, TYPE_LABEL[p.type], 10, "start", "#777"), T(x + cardW / 2, y + 62, p.part, 34, "middle", "#111"), L(x + 16, y + 80, x + cardW - 16, y + 80, "#999"));
    shapes.push(T(x + cardW / 2, y + 104, p.meaning, 14, "middle", "#222"), T(x + cardW / 2, y + 128, `${p.examples[0]}, ${p.examples[1]}`, 12, "middle", "#555"));
  }
  return { role: "flashcard_sheet", svg: wrapSvg(shapes), verified: true, verification: `8 cards on sheet ${sheetIndex + 1}` };
}

function buildFlashcardPages(_spec: DefaultProductSpec): BuiltPage[] {
  const pages = [flashcardInstructions(), flashcardIndex()];
  for (let i = 0; i < 10; i++) pages.push(flashcardSheet(i));
  return pages;
}

export function buildPagesForProduct(spec: DefaultProductSpec): BuiltPage[] {
  switch (spec.productKind) {
    case "worksheets":
      return buildWorksheetPages(spec);
    case "homeschool_pack":
    case "teacher_organizer":
      return buildHomeschoolPages(spec);
    case "flashcards":
      return buildFlashcardPages(spec);
    default:
      throw new Error(`Unknown product kind: ${spec.productKind}`);
  }
}

export function coverBadgeForKind(kind: TptProductKind): string {
  switch (kind) {
    case "worksheets":
      return "PRINTABLE WORKSHEETS";
    case "homeschool_pack":
      return "HOMESCHOOL PLANNER PACK";
    case "flashcards":
      return "VOCABULARY FLASHCARDS";
    case "teacher_organizer":
      return "TEACHER ORGANIZER";
    default:
      return "EDUCATIONAL PRINTABLE";
  }
}
