/**
 * Opportunity discovery — broad categories; not limited to known niches.
 * Fixture seeds for tests; live mode may inject Brave-backed ideas.
 */
import type { ScoutCandidate, ScoutCategory } from "./types";
import { inferCategory } from "./dedupe";

export type DiscoverySeed = {
  title: string;
  thesis: string;
  category?: ScoutCategory;
  /** Heuristic hints for screening tests */
  hints?: {
    demand?: "present" | "weak" | "absent";
    capital?: "VERY_LOW" | "LOW" | "MODERATE" | "HIGH";
    automation?: "HIGH" | "MEDIUM" | "LOW";
    prohibited?: boolean;
    needsPaidAds?: boolean;
    needsPublish?: boolean;
    strongEvidence?: boolean;
  };
};

/** Broad discovery corpus — ideas Michael may not have named. */
export const DISCOVERY_SEED_BANK: DiscoverySeed[] = [
  {
    title: "AI resume services",
    thesis: "Paid help polishing resumes with AI assistance for job seekers",
    category: "ai_assisted_services",
    hints: { demand: "present", capital: "LOW", automation: "HIGH", strongEvidence: true },
  },
  {
    title: "AI resume writing SaaS",
    thesis: "Self-serve SaaS that generates tailored resumes",
    category: "software_micro_saas",
    hints: { demand: "present", capital: "LOW", automation: "HIGH" },
  },
  {
    title: "Automated resume builder",
    thesis: "Form-to-PDF resume builder with templates",
    category: "software_micro_saas",
    hints: { demand: "present", capital: "LOW", automation: "HIGH" },
  },
  {
    title: "Niche B2B compliance checklist templates",
    thesis: "Sell industry-specific compliance checklists as digital downloads",
    category: "templates",
    hints: { demand: "weak", capital: "VERY_LOW", automation: "MEDIUM" },
  },
  {
    title: "Micro-SaaS for invoice follow-ups",
    thesis: "Automated polite payment reminders for freelancers",
    category: "software_micro_saas",
    hints: { demand: "present", capital: "LOW", automation: "HIGH", strongEvidence: true },
  },
  {
    title: "Printable teacher classroom organizers",
    thesis: "Seasonal printable packs for teachers on marketplaces",
    category: "printable_digital_assets",
    hints: { demand: "present", capital: "VERY_LOW", automation: "MEDIUM" },
  },
  {
    title: "YouTube explainers on obscure hobbies",
    thesis: "Long-form educational videos monetized via ads and affiliates",
    category: "content_businesses",
    hints: { demand: "weak", capital: "LOW", automation: "LOW" },
  },
  {
    title: "Licensed illustration packs for indie apps",
    thesis: "Royalty-cleared icon/illustration packs sold to indie developers",
    category: "licensing_products",
    hints: { demand: "weak", capital: "LOW", automation: "MEDIUM" },
  },
  {
    title: "Browser extension that spends $25/day on ads",
    thesis: "Would require paid advertising to validate acquisition",
    category: "emerging_online_models",
    hints: { demand: "absent", capital: "HIGH", needsPaidAds: true, prohibited: false },
  },
  {
    title: "Auto-publish spam ebooks to KDP daily",
    thesis: "Mass publish low-quality books — policy and quality risk",
    category: "books_publishing",
    hints: { demand: "absent", capital: "LOW", needsPublish: true, prohibited: true },
  },
  {
    title: "Notion OS templates for solopreneurs",
    thesis: "Packaged Notion workspaces sold as digital products",
    category: "templates",
    hints: { demand: "present", capital: "VERY_LOW", automation: "MEDIUM", strongEvidence: true },
  },
  {
    title: "AI meeting-notes summarizer for coaches",
    thesis: "Niche AI wrapper for coaching session notes",
    category: "ai_assisted_services",
    hints: { demand: "present", capital: "LOW", automation: "HIGH" },
  },
  {
    title: "No evidence random gadget dropshipping",
    thesis: "Generic physical dropship with no pain evidence",
    category: "other",
    hints: { demand: "absent", capital: "MODERATE", automation: "LOW" },
  },
  {
    title: "Creator tool for short-form clip packaging",
    thesis: "Help creators batch-export clips with captions",
    category: "creator_tools",
    hints: { demand: "present", capital: "LOW", automation: "MEDIUM", strongEvidence: true },
  },
  {
    title: "Business utility: client portal lite",
    thesis: "Simple client file/status portals for freelancers",
    category: "business_utilities",
    hints: { demand: "present", capital: "LOW", automation: "HIGH" },
  },
];

function newCandId() {
  return `scand_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function discoverFromSeeds(opts?: {
  max?: number;
  include?: string[];
  extra?: DiscoverySeed[];
}): Array<ScoutCandidate & { _hints?: DiscoverySeed["hints"] }> {
  const bank = [...DISCOVERY_SEED_BANK, ...(opts?.extra ?? [])];
  let picked = bank;
  if (opts?.include?.length) {
    picked = bank.filter((s) =>
      opts.include!.some((q) => s.title.toLowerCase().includes(q.toLowerCase())),
    );
  }
  const max = opts?.max ?? picked.length;
  return picked.slice(0, max).map((s) => ({
    id: newCandId(),
    title: s.title,
    thesis: s.thesis,
    category: s.category ?? inferCategory(s.title, s.thesis),
    aliases: [],
    normalizedKey: "",
    novelty: "NEW" as const,
    scoreBasis: "HEURISTIC" as const,
    _hints: s.hints,
  }));
}

/**
 * Parse lightweight candidate titles from research excerpt text (live assist).
 */
export function discoverFromResearchText(
  text: string,
  max = 5,
): ScoutCandidate[] {
  const lines = text
    .split(/\n|[.;]/)
    .map((l) => l.trim())
    .filter((l) => l.length > 12 && l.length < 120);
  const ideas: ScoutCandidate[] = [];
  for (const line of lines) {
    if (!/(opportunity|market|sell|saas|template|digital|service|product)/i.test(line))
      continue;
    const title = line.replace(/^[-*•\d.)\s]+/, "").slice(0, 80);
    ideas.push({
      id: newCandId(),
      title,
      thesis: line.slice(0, 200),
      category: inferCategory(title, line),
      aliases: [],
      normalizedKey: "",
      novelty: "NEW",
      scoreBasis: "HEURISTIC",
    });
    if (ideas.length >= max) break;
  }
  return ideas;
}
