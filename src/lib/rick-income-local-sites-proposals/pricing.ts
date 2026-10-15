import type { PricingTestMatrix } from "./types.js";
import { LOCAL_SITES_PROPOSALS_ROADMAP_ITEM } from "./types.js";

/** Michael must approve any change before quoting or contracting. */
export const PRICING_AUTHORITY_NOTE =
  "Pricing test bands only. Michael approves every quote, contract, and price change before a prospect sees it.";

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
        label: "Starter refresh",
        setupUsd: 300,
        summary: "Single high-impact page or homepage rebuild on the agreed stack.",
        includes: [
          "Mobile-first hero with tap-to-call",
          "Hours, service area, and one primary CTA",
          "HTTPS and basic form smoke test",
          "Handoff checklist for Michael",
        ],
      },
      {
        id: "standard",
        label: "Standard site",
        setupUsd: 750,
        summary: "Multi-page service business site (typically 4–6 pages) with demo-aligned layout.",
        includes: [
          "Everything in Starter",
          "Services, about, and contact pages",
          "On-brand typography and color from demo preview",
          "GBP link match check",
        ],
      },
      {
        id: "premium",
        label: "Premium replacement",
        setupUsd: 1500,
        summary: "Full replacement-site delivery when the demo concept is accepted as the direction.",
        includes: [
          "Everything in Standard",
          "Gallery or testimonial block",
          "Structured local SEO titles and meta",
          "30-day post-launch fix window for launch bugs",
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
        summary: "Small business default after a sale.",
        permittedUpdates: "Up to 30 minutes of text/image tweaks per month (unused minutes do not roll).",
        monitoring: "Weekly uptime + monthly backup verification.",
        maintenance: "Patches, broken-link spot check, form delivery test quarterly.",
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
