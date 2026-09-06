import type { ResearchSource } from "@/lib/rick-research/types";

/** Built-in source registry. Live adapters may expand this later. */
export const SOURCE_REGISTRY: ResearchSource[] = [
  {
    id: "fixture_preschool_patterns",
    name: "Fixture: preschool story pattern notes",
    kind: "fixture",
    credibility: "medium",
    notes: "Local curated fixture for offline smoke — not live market data.",
  },
  {
    id: "fixture_yt_kids_constraints",
    name: "Fixture: kids-content constraint notes",
    kind: "fixture",
    credibility: "high",
    notes: "Policy/constraint patterns only — not viewership claims.",
  },
  {
    id: "web_wikipedia_childrens_lit",
    name: "Wikipedia: Children's literature",
    url: "https://en.wikipedia.org/wiki/Children%27s_literature",
    kind: "web",
    credibility: "medium",
  },
  {
    id: "manual_user",
    name: "Manual user-supplied notes",
    kind: "manual",
    credibility: "high",
    notes: "Michael-provided context for a run.",
  },
];

export function getSource(id: string): ResearchSource | undefined {
  return SOURCE_REGISTRY.find((s) => s.id === id);
}

export function sourcesForMode(mode: "fixture" | "live" | "mixed"): ResearchSource[] {
  if (mode === "fixture") {
    return SOURCE_REGISTRY.filter((s) => s.kind === "fixture" || s.kind === "manual");
  }
  if (mode === "live") {
    return SOURCE_REGISTRY.filter((s) => s.kind === "web" || s.kind === "manual");
  }
  return SOURCE_REGISTRY;
}
