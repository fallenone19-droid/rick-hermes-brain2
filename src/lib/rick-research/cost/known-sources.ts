/**
 * Known authoritative source registry — data-driven, not hardcoded in app logic.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { KnownSourceRecord } from "./types";

const STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-known-sources.json",
);

/** Seed records — loaded once into store if empty. */
export const KNOWN_SOURCE_SEEDS: KnownSourceRecord[] = [
  {
    sourceId: "kdp_ai_content_guidelines",
    domain: "kdp.amazon.com",
    sourceType: "platform_policy",
    authorityClass: "PLATFORM_POLICY",
    knownUrls: [
      "https://kdp.amazon.com/en_US/help/topic/G200672390",
      "https://kdp.amazon.com/en_US/help/topic/G200747430",
    ],
    topics: ["kdp", "kindle", "ai content", "publishing policy", "amazon kdp"],
    refreshPolicyDays: 14,
    notes: "Amazon KDP help / content guidelines",
  },
  {
    sourceId: "openai_docs",
    domain: "platform.openai.com",
    sourceType: "documentation",
    authorityClass: "DOCUMENTATION",
    knownUrls: [
      "https://platform.openai.com/docs",
      "https://platform.openai.com/docs/overview",
    ],
    topics: ["openai", "api", "gpt", "chatgpt documentation"],
    refreshPolicyDays: 7,
  },
  {
    sourceId: "openai_official",
    domain: "openai.com",
    sourceType: "vendor",
    authorityClass: "VENDOR",
    knownUrls: ["https://openai.com/", "https://openai.com/policies"],
    topics: ["openai", "policy", "terms"],
    refreshPolicyDays: 14,
  },
  {
    sourceId: "nvidia_official",
    domain: "www.nvidia.com",
    sourceType: "vendor",
    authorityClass: "VENDOR",
    knownUrls: [
      "https://www.nvidia.com/en-us/",
      "https://www.nvidia.com/en-us/geforce/",
    ],
    topics: ["nvidia", "gpu", "geforce", "product specs"],
    refreshPolicyDays: 14,
  },
  {
    sourceId: "etsy_legal",
    domain: "www.etsy.com",
    sourceType: "platform_policy",
    authorityClass: "PLATFORM_POLICY",
    knownUrls: [
      "https://www.etsy.com/legal/terms-of-use",
      "https://www.etsy.com/legal/sellers",
    ],
    topics: ["etsy", "seller policy", "terms", "fees"],
    refreshPolicyDays: 14,
  },
  {
    sourceId: "irs_gov",
    domain: "www.irs.gov",
    sourceType: "government",
    authorityClass: "GOVERNMENT",
    knownUrls: ["https://www.irs.gov/"],
    topics: ["irs", "tax", "business tax", "self employment"],
    refreshPolicyDays: 30,
  },
  {
    sourceId: "wikipedia_childrens_lit",
    domain: "en.wikipedia.org",
    sourceType: "reference",
    authorityClass: "OTHER",
    knownUrls: ["https://en.wikipedia.org/wiki/Children%27s_literature"],
    topics: ["children's literature", "kids books", "picture books"],
    refreshPolicyDays: 30,
  },
];

type Store = { version: 1; sources: KnownSourceRecord[] };

async function loadStore(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Store;
    if (parsed.sources?.length) return { version: 1, sources: parsed.sources };
  } catch {
    /* seed */
  }
  const seeded: Store = { version: 1, sources: [...KNOWN_SOURCE_SEEDS] };
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, `${JSON.stringify(seeded, null, 2)}\n`, "utf8");
  return seeded;
}

async function saveStore(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export async function listKnownSources(): Promise<KnownSourceRecord[]> {
  return (await loadStore()).sources;
}

export async function upsertKnownSource(
  record: KnownSourceRecord,
): Promise<KnownSourceRecord> {
  const store = await loadStore();
  const i = store.sources.findIndex((s) => s.sourceId === record.sourceId);
  if (i >= 0) store.sources[i] = record;
  else store.sources.push(record);
  await saveStore(store);
  return record;
}

export async function markKnownSourceFetched(
  sourceId: string,
  at = new Date().toISOString(),
): Promise<void> {
  const store = await loadStore();
  const s = store.sources.find((x) => x.sourceId === sourceId);
  if (!s) return;
  s.lastSuccessfulFetch = at;
  await saveStore(store);
}

/** Match question tokens to known sources / topics. */
export function matchKnownSources(
  question: string,
  sources: KnownSourceRecord[],
): KnownSourceRecord[] {
  const q = question.toLowerCase();
  const scored = sources
    .map((s) => {
      let score = 0;
      for (const t of s.topics) {
        if (q.includes(t.toLowerCase())) score += 2;
      }
      if (q.includes(s.domain.replace(/^www\./, ""))) score += 3;
      if (
        /policy|terms|guidelines|official|documentation|spec|pricing|fees/i.test(
          q,
        ) &&
        (s.authorityClass === "PLATFORM_POLICY" ||
          s.authorityClass === "GOVERNMENT" ||
          s.authorityClass === "DOCUMENTATION" ||
          s.authorityClass === "VENDOR")
      ) {
        score += 1;
      }
      return { s, score };
    })
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score);
  return scored.map((x) => x.s);
}

export function inferAccessMode(
  question: string,
  explicit?: import("./types").ResearchAccessMode,
): import("./types").ResearchAccessMode {
  if (explicit && explicit !== "AUTO") return explicit;
  const q = question.toLowerCase();
  if (
    /find new|discover|appearing this week|nobody|new opportunities|new competitors|what.?s new/i.test(
      q,
    )
  ) {
    return "DISCOVERY";
  }
  if (/verify|confirm|official|policy|guidelines|documentation|exact (fee|price|spec)/i.test(q)) {
    return "VERIFICATION";
  }
  if (/has .+ changed|did .+ change|changed\b|refresh|update on|monitor/i.test(q)) {
    return "MONITORING";
  }
  if (/refresh|re-?check|stale/i.test(q)) return "REFRESH";
  return "AUTO";
}
