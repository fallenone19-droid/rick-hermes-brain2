import type {
  BooksCase,
  CodeCase,
  ListingsCase,
  ResearchCase,
  VideoScriptsCase,
} from "./graders";
import type { RickEvalArea } from "./types";

export type RickEvalFixtureSet = {
  fixtureSetVersion: string;
  areas: Record<RickEvalArea, unknown[]>;
};

/** Fixed cases — do not edit without bumping fixtureSetVersion in manifest.json and types. */
export const RICK_EVAL_FIXTURES: RickEvalFixtureSet = {
  fixtureSetVersion: "2026-10-16",
  areas: {
    code: [
      {
        id: "code-001",
        candidate: `Goal: Add a read-only health line for Rick eval scores.
Constraints: No loop file edits; use temp dirs in tests; no secrets in output.
Done when: npm run smoke:rick-evals passes and Health shows the latest overall score.`,
      },
      {
        id: "code-002",
        candidate: `Goal: Wire trademark check into listing gate.
Constraints: Hermes home only; never read .env in logs.
Done when: Buyer rubric reports trademark PASS on the golden fixture listing.`,
      },
    ] satisfies CodeCase[],
    books: [
      {
        id: "books-001",
        candidate: `Chapter 3: The Gate Before Merge
Title: Why HEAD binding beats hope
Target: 2200 words
Beats: (1) Michael approves once. (2) Rick revalidates SHA. (3) Merger refuses stale gates.`,
      },
      {
        id: "books-002",
        candidate: `Chapter 1: Cheap Research That Stays Honest
Title: Sources, dates, and confidence labels
Target: 1800 words
Sections: Playbook recap, teardown of a bad blog post, checklist for Rick workers.`,
      },
    ] satisfies BooksCase[],
    listings: [
      {
        id: "listings-001",
        input: {
          productId: "eval-golden-planner",
          title: "Minimal weekly planner PDF printable A4 US letter",
          descriptionLines: [
            "Instant download: one PDF, print at home.",
            "Personal use only — not included: physical shipment, tax advice, or commercial license.",
            "Original layout; fonts licensed for digital resale.",
          ],
          tags: ["planner", "printable", "pdf", "weekly"],
          niche: "productivity printables",
          fileTypes: ["PDF"],
          assetProvenanceNote: "Original layout and icons created in Affinity Designer.",
          aiDisclosure: "",
          whatsNotIncluded: ["No physical item ships."],
        },
      },
      {
        id: "listings-002",
        input: {
          productId: "eval-golden-tracker",
          title: "Freelance income expense log spreadsheet CSV",
          descriptionLines: [
            "Digital download CSV plus quick-start PDF.",
            "What's not included: accounting advice or tax filing.",
            "Personal use license; contact shop for commercial terms.",
          ],
          tags: ["freelance", "csv", "expense", "tracker"],
          niche: "small business printables",
          fileTypes: ["CSV", "PDF"],
          assetProvenanceNote: "Template authored in-house; no stock art.",
          aiDisclosure: "",
        },
      },
    ] satisfies ListingsCase[],
    video_scripts: [
      {
        id: "video-001",
        candidate: `Hook: Rick is not allowed to merge your pull request — here is the one gate that still blocks bad landings.
0:00 Why workers never merge
1:10 The Hermes gate card
2:40 What Michael actually approves
CTA: Subscribe for the next breakdown and grab the checklist in the description.`,
      },
      {
        id: "video-002",
        candidate: `## Hook
Three signs your Etsy listing will get returned before ads spend a dollar.
## Body
1:05 File type missing in title
2:20 Trademark screen
3:05 Asset provenance blank
## CTA
Link in description for the buyer rubric PDF — subscribe for weekly shop teardowns.`,
      },
    ] satisfies VideoScriptsCase[],
    research: [
      {
        id: "research-001",
        candidate: `Etsy instant-download listings must state file formats in the first screen.
(source: Etsy Seller Handbook — digital items overview, checked 2026-10-10)
confidence: high
Unverified: exact fee percentages change — check Seller Handbook before pricing.`,
      },
      {
        id: "research-002",
        candidate: `Google Business Profile allows service-area businesses without a public storefront address when configured per guidelines.
(source: Google Business Profile help — service-area businesses, checked 2026-10-08)
confidence: medium
Unverified: ranking factors are not published as a fixed checklist.`,
      },
    ] satisfies ResearchCase[],
  },
};
