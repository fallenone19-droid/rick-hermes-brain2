/**
 * Real teaching content for the three TPT sample packs: fraction items with answers computed (never typed in), and the
 * prefix, suffix and root cards. Everything here is original wording; nothing is copied from a marketplace listing.
 */
import { seededRng } from "../rick-activity-books/rng";

export type FracItem =
  | { kind: "missing_numerator"; a: number; b: number; d: number; answer: number }
  | { kind: "missing_denominator"; a: number; b: number; c: number; answer: number }
  | { kind: "compare"; a: number; b: number; c: number; d: number; answer: "<" | ">" | "=" }
  | { kind: "simplify"; c: number; d: number; a: number; b: number }
  | { kind: "shade"; a: number; b: number; d: number; answer: number }
  | { kind: "word"; text: string; answer: string }
  | { kind: "match"; left: [number, number]; right: [number, number] };

const gcd = (x: number, y: number): number => (y ? gcd(y, x % y) : x);
const SIMPLE: Array<[number, number]> = [[1, 2], [1, 3], [2, 3], [1, 4], [3, 4], [1, 5], [2, 5], [3, 5], [4, 5], [1, 6], [5, 6], [1, 8], [3, 8], [5, 8], [7, 8], [1, 10], [3, 10], [7, 10]];
const pick = <T,>(rng: () => number, list: readonly T[]): T => list[Math.floor(rng() * list.length)];

/** The independent check: a fraction item's answer must hold by cross-multiplying. */
export function itemIsCorrect(it: FracItem): boolean {
  switch (it.kind) {
    case "missing_numerator":
      return it.a * it.d === it.answer * it.b;
    case "missing_denominator":
      return it.a * it.answer === it.c * it.b;
    case "compare": {
      const l = it.a * it.d;
      const r = it.c * it.b;
      return it.answer === (l === r ? "=" : l < r ? "<" : ">");
    }
    case "simplify":
      return it.c * it.b === it.a * it.d && gcd(it.a, it.b) === 1;
    case "shade":
      return it.a * it.d === it.answer * it.b;
    case "match":
      return it.left[0] * it.right[1] === it.right[0] * it.left[1];
    case "word":
      return it.answer.length > 0;
  }
}

function equivalentOf(rng: () => number): { a: number; b: number; m: number } {
  const [a, b] = pick(rng, SIMPLE);
  const m = 2 + Math.floor(rng() * 4); // 2..5
  return { a, b, m };
}

export function fractionItems(kind: FracItem["kind"], count: number, seed: string): FracItem[] {
  const rng = seededRng(seed);
  const out: FracItem[] = [];
  const seen = new Set<string>();
  let guard = 0;
  while (out.length < count && guard++ < 500) {
    let it: FracItem;
    if (kind === "missing_numerator") {
      const { a, b, m } = equivalentOf(rng);
      it = { kind, a, b, d: b * m, answer: a * m };
    } else if (kind === "missing_denominator") {
      const { a, b, m } = equivalentOf(rng);
      it = { kind, a, b, c: a * m, answer: b * m };
    } else if (kind === "compare") {
      const [a, b] = pick(rng, SIMPLE);
      let c: number;
      let d: number;
      if (out.length % 4 === 3) {
        const m = 2 + Math.floor(rng() * 3);
        c = a * m;
        d = b * m; // equal
      } else {
        [c, d] = pick(rng, SIMPLE);
      }
      const l = a * d;
      const r = c * b;
      it = { kind, a, b, c, d, answer: l === r ? "=" : l < r ? "<" : ">" };
    } else if (kind === "simplify") {
      const { a, b, m } = equivalentOf(rng);
      it = { kind, c: a * m, d: b * m, a, b };
    } else if (kind === "shade") {
      const { a, b, m } = equivalentOf(rng);
      it = { kind, a, b, d: b * m, answer: a * m };
    } else if (kind === "match") {
      const { a, b, m } = equivalentOf(rng);
      it = { kind, left: [a, b], right: [a * m, b * m] };
    } else {
      throw new Error("word items come from wordProblems()");
    }
    // matching pages need every left-hand fraction different, or two letters would both be right
    const key = it.kind === "match" ? `${it.left[0]}/${it.left[1]}` : JSON.stringify(it);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(it);
  }
  if (out.length < count) throw new Error(`could not make ${count} different ${kind} items`);
  return out;
}

const NAMES = ["Mia", "Leo", "Ava", "Noah", "Zoe", "Sam", "Ivy", "Max", "Ella", "Omar", "Lena", "Raj"];
const THINGS = ["pizza", "ribbon", "garden bed", "chocolate bar", "sandwich", "tray of brownies", "jar of paint", "length of rope"];

export function wordProblems(count: number, seed: string): FracItem[] {
  const rng = seededRng(seed);
  const out: FracItem[] = [];
  for (let i = 0; i < count; i++) {
    const [a, b] = pick(rng, SIMPLE);
    const m = 2 + Math.floor(rng() * 3);
    const same = i % 3 === 0;
    const [c, d] = same ? [a * m, b * m] : pick(rng, SIMPLE);
    const n1 = NAMES[(i * 2) % NAMES.length];
    const n2 = NAMES[(i * 2 + 1) % NAMES.length];
    const thing = THINGS[(i + Math.floor(rng() * 3)) % THINGS.length];
    const l = a * d;
    const r = c * b;
    const answer = l === r ? `Neither: ${a}/${b} = ${c}/${d}, the same amount` : l > r ? `${n1} (${a}/${b} is more than ${c}/${d})` : `${n2} (${c}/${d} is more than ${a}/${b})`;
    out.push({ kind: "word", text: `${n1} used ${a}/${b} of a ${thing}. ${n2} used ${c}/${d} of an identical one. Who used more?`, answer });
  }
  return out;
}

export type WordPart = { part: string; meaning: string; examples: [string, string]; type: "prefix" | "suffix" | "root" };
const w = (type: WordPart["type"], part: string, meaning: string, e1: string, e2: string): WordPart => ({ type, part, meaning, examples: [e1, e2] });

export const WORD_PARTS: WordPart[] = [
  w("prefix", "un-", "not, the opposite of", "unhappy", "undo"), w("prefix", "re-", "again", "rebuild", "reread"),
  w("prefix", "pre-", "before", "preview", "prepay"), w("prefix", "dis-", "not, apart", "disagree", "dislike"),
  w("prefix", "mis-", "wrongly", "misspell", "misplace"), w("prefix", "over-", "too much", "overcook", "overdue"),
  w("prefix", "under-", "too little, below", "undercook", "underline"), w("prefix", "sub-", "under", "submarine", "subway"),
  w("prefix", "trans-", "across", "transport", "translate"), w("prefix", "anti-", "against", "antifreeze", "antibody"),
  w("prefix", "bi-", "two", "bicycle", "bilingual"), w("prefix", "tri-", "three", "triangle", "tricycle"),
  w("prefix", "auto-", "self", "autograph", "automatic"), w("prefix", "inter-", "between", "international", "interact"),
  w("prefix", "non-", "not", "nonsense", "nonstop"), w("prefix", "semi-", "half", "semicircle", "semifinal"),
  w("prefix", "multi-", "many", "multicolor", "multiply"), w("prefix", "super-", "above, beyond", "superhero", "supermarket"),
  w("prefix", "fore-", "in front, before", "forecast", "forehead"), w("prefix", "mid-", "middle", "midday", "midway"),
  w("prefix", "in-", "not", "incorrect", "invisible"), w("prefix", "en-", "make, put into", "enlarge", "encircle"),
  w("prefix", "ex-", "out, former", "exit", "export"), w("prefix", "mono-", "one", "monorail", "monologue"),
  w("suffix", "-able", "can be done", "washable", "readable"), w("suffix", "-less", "without", "careless", "homeless"),
  w("suffix", "-ful", "full of", "joyful", "helpful"), w("suffix", "-ness", "state of being", "kindness", "darkness"),
  w("suffix", "-ment", "result or act of", "movement", "payment"), w("suffix", "-tion", "act or process of", "action", "creation"),
  w("suffix", "-ive", "tending to", "active", "creative"), w("suffix", "-ous", "full of", "famous", "joyous"),
  w("suffix", "-est", "most", "fastest", "tallest"), w("suffix", "-ly", "in a way", "quickly", "gently"),
  w("suffix", "-er", "more, one who", "teacher", "taller"), w("suffix", "-ish", "somewhat, like", "childish", "reddish"),
  w("suffix", "-ist", "one who does", "artist", "scientist"), w("suffix", "-ize", "to make", "organize", "memorize"),
  w("suffix", "-al", "relating to", "musical", "seasonal"), w("suffix", "-ity", "state or quality of", "activity", "equality"),
  w("suffix", "-hood", "condition of", "childhood", "neighborhood"), w("suffix", "-ship", "state, skill", "friendship", "leadership"),
  w("suffix", "-ward", "in the direction of", "forward", "backward"), w("suffix", "-y", "full of, like", "sunny", "rainy"),
  w("root", "graph", "write, draw", "autograph", "photograph"), w("root", "phon", "sound", "telephone", "microphone"),
  w("root", "scope", "see, look at", "telescope", "microscope"), w("root", "port", "carry", "transport", "portable"),
  w("root", "struct", "build", "construct", "structure"), w("root", "ject", "throw", "reject", "eject"),
  w("root", "meter", "measure", "thermometer", "kilometer"), w("root", "logy", "study of", "biology", "geology"),
  w("root", "bio", "life", "biology", "biography"), w("root", "geo", "earth", "geography", "geology"),
  w("root", "hydro", "water", "hydrant", "dehydrate"), w("root", "tele", "far away", "television", "telescope"),
  w("root", "photo", "light", "photograph", "photosynthesis"), w("root", "aud", "hear", "audio", "audience"),
  w("root", "vis", "see", "vision", "visible"), w("root", "dict", "say, speak", "dictate", "predict"),
  w("root", "script", "write", "manuscript", "describe"), w("root", "spect", "look", "inspect", "spectator"),
  w("root", "vert", "turn", "convert", "reverse"), w("root", "rupt", "break", "erupt", "interrupt"),
  w("root", "mit", "send", "submit", "transmit"), w("root", "tract", "pull, drag", "tractor", "attract"),
  w("root", "ped", "foot", "pedal", "pedestrian"), w("root", "man", "hand", "manual", "manufacture"),
  w("root", "chron", "time", "chronic", "synchronize"), w("root", "terr", "land, earth", "territory", "terrain"),
  w("root", "aqua", "water", "aquarium", "aquatic"), w("root", "astro", "star", "astronaut", "astronomy"),
  w("root", "cycl", "circle, wheel", "bicycle", "recycle"), w("root", "form", "shape", "transform", "reform"),
  w("root", "gen", "birth, kind", "generate", "generation"), w("root", "liber", "free", "liberty", "liberate"),
  w("root", "mal", "bad", "malfunction", "malnutrition"), w("root", "bene", "good, well", "benefit", "benevolent"),
  w("root", "fract", "break", "fracture", "fraction"), w("root", "sect", "cut", "section", "dissect"),
];
