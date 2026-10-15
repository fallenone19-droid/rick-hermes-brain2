import type { PricingTestMatrix } from "./types.js";
import { LOCAL_SITES_PROPOSALS_ROADMAP_ITEM } from "./types.js";

/** Michael must approve any change before quoting or contracting. */
export const PRICING_AUTHORITY_NOTE =
  "Prices follow websites.md 2B (every number an estimate until real clients answer). Monitor and Care Plus are not in websites.md and are unconfirmed test bands. Michael approves every quote, contract, and price change before a prospect sees it.";

export function defaultPricingTestMatrix(taskId?: string): PricingTestMatrix {
  return {
    schemaVersion: 1,
    roadmapItem: LOCAL_SITES_PROPOSALS_ROADMAP_ITEM,
    taskId,
    updatedAt: new Date().toISOString().slice(0, 10),
    authorityNote: PRICING_AUTHORITY_NOTE,
    contractNote:
      "No contract text is binding until Michael edits and signs. Rick drafts; Michael owns legal and pricing.",
    setupTiers: [
      {
        id: "starter",
        label: "Redesign",
        setupUsd: 900,
        foundingSetupUsd: 600,
        summary: "Site Starter or Site Plus built on the business's existing content and domain (websites.md 2B, package C; \"from\" prices).",
        includes: [
          "Built on the business's existing content and domain",
          "Mobile-first layout with tap-to-call",
          "Hours, service area, and one primary CTA",
          "HTTPS and basic form smoke test",
        ],
      },
      {
        id: "standard",
        label: "Site Starter",
        setupUsd: 1200,
        foundingSetupUsd: 750,
        summary: "Up to 5 pages, mobile-first, contact form, map, click-to-call, basic local SEO, 1 revision round, 30 days of fixes (websites.md 2B, package A).",
        includes: [
          "Up to 5 pages: services, about, and contact",
          "Contact form, map, click-to-call, Google Business Profile link",
          "Basic local SEO and a privacy page",
          "1 revision round and 30 days of fixes",
        ],
      },
      {
        id: "premium",
        label: "Site Plus",
        setupUsd: 2200,
        foundingSetupUsd: 1500,
        summary: "Up to 10 pages, gallery, analytics, Search Console, structured data, 2 revision rounds (websites.md 2B, package B).",
        includes: [
          "Everything in Site Starter, up to 10 pages",
          "Gallery, analytics, and Search Console",
          "Structured data for local search",
          "2 revision rounds",
        ],
      },
    ],
    careTiers: [
      {
        id: "monitor",
        label: "Monitor",
        monthlyUsd: 30,
        summary: "Keep the lights on after launch.",
        permittedUpdates: "No content edits included; request quotes for changes.",
        monitoring: "Weekly uptime check and SSL expiry watch.",
        maintenance: "Security patches on managed host; plugin updates if WordPress.",
      },
      {
        id: "care",
        label: "Care",
        monthlyUsd: 75,
        foundingMonthlyUsd: 49,
        foundingMonths: 6,
        summary: "Small business default after a sale (websites.md 2B, package D).",
        permittedUpdates: "Up to 1 hour of edits per month (unused time does not roll).",
        monitoring: "Hosting watch and uptime check.",
        maintenance: "Backups and security updates.",
      },
      {
        id: "plus",
        label: "Care Plus",
        monthlyUsd: 150,
        summary: "Higher-touch owners who want proactive hygiene.",
        permittedUpdates: "Up to 90 minutes of edits per month across copy, photos, and hours.",
        monitoring: "Uptime with alert to Michael; monthly performance sanity note.",
        maintenance: "Everything in Care plus seasonal CTA review and GBP post draft for Michael to publish.",
      },
    ],
  };
}
