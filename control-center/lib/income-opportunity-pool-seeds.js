/**
 * Income opportunity pool — researched lanes (research-only worker intake).
 * Source: 01 Human/Goals.md · roadmap_item=income-opportunity-pool
 * Scored with income-opportunity-engine dimensions; not launched from this file.
 */

/** @type {ReadonlyArray<{
 *   seedId: string,
 *   title: string,
 *   lane: string,
 *   thesis: string,
 *   researchNote: string,
 *   sourceTaskId: string,
 *   base: import("./income-opportunity-engine-core.js").IncomeOppDimensions,
 * }>} */
export const INCOME_OPPORTUNITY_POOL_RESEARCH_SEEDS = Object.freeze([
  {
    seedId: "design_assets_dev_tools",
    title: "Design asset packs + small developer utilities (Gumroad / Etsy digital)",
    lane: "digital",
    thesis:
      "Sell UI kits, icon sets, and tiny dev helpers (CLI snippets, VS Code themes) where Rick can generate variants fast and Michael polishes brand.",
    researchNote:
      "Crowded but perennial demand on Gumroad/Etsy; low COGS; fits existing digital_template_shop lane with a dev-audience wedge.",
    sourceTaskId: "rt_94aa96c8ced8",
    base: {
      demand: 7.4,
      competition: 7.8,
      startupCost: 2.2,
      timeToFirstDollar: 7.8,
      recurringPotential: 5.2,
      risk: 2.8,
      platformRuleExposure: 3.8,
      skillFit: 8.4,
    },
  },
  {
    seedId: "ai_workflow_templates",
    title: "AI workflow template shop (Notion / Cursor rules / n8n kits)",
    lane: "digital",
    thesis:
      "Package Rick-style agent workflows as paid templates for solopreneurs—brainstorm → research → publish pipelines with clear disclaimers.",
    researchNote:
      "Active marketplace for Notion+AI bundles (content engines, launch kits); strongest overlap with Hermes skills and CC patterns.",
    sourceTaskId: "rt_94aa96c8ced8",
    base: {
      demand: 8.1,
      competition: 7.2,
      startupCost: 1.8,
      timeToFirstDollar: 8.2,
      recurringPotential: 6.4,
      risk: 4.2,
      platformRuleExposure: 5.8,
      skillFit: 9.6,
    },
  },
  {
    seedId: "niche_databases_market_reports",
    title: "Niche databases & market reports (CSV + PDF research products)",
    lane: "digital",
    thesis:
      "Curated datasets and short reports for one vertical (e.g. indie SaaS tools, preschool creators) sold as updates—not fabricated revenue stats.",
    researchNote:
      "Services like niche-report products validate willingness to pay for structured research; Rick can automate collection with human review gates.",
    sourceTaskId: "rt_94aa96c8ced8",
    base: {
      demand: 6.2,
      competition: 5.4,
      startupCost: 4.5,
      timeToFirstDollar: 5.1,
      recurringPotential: 7.8,
      risk: 4.0,
      platformRuleExposure: 4.8,
      skillFit: 7.6,
    },
  },
  {
    seedId: "resume_products",
    title: "Resume & portfolio products (ATS templates + micro-guides)",
    lane: "digital",
    thesis:
      "Template + short guide bundles for engineers switching roles; avoid generic AI spam with tight positioning and printable PDFs.",
    researchNote:
      "High search volume and fast first listing, but extreme competition; treat as volume SEO play with low support surface.",
    sourceTaskId: "rt_94aa96c8ced8",
    base: {
      demand: 7.0,
      competition: 8.6,
      startupCost: 1.5,
      timeToFirstDollar: 8.5,
      recurringPotential: 3.8,
      risk: 2.2,
      platformRuleExposure: 3.2,
      skillFit: 6.8,
    },
  },
  {
    seedId: "personalized_digital_products",
    title: "Personalized digital products (name art, custom planners, kid labels)",
    lane: "digital",
    thesis:
      "Semi-automated personalization pipeline: buyer inputs → Rick generates asset → human QC → delivery; pairs with Etsy printables.",
    researchNote:
      "Etsy personalization demand is steady; automation reduces fulfillment time but QC and policy compliance matter.",
    sourceTaskId: "rt_94aa96c8ced8",
    base: {
      demand: 7.1,
      competition: 7.0,
      startupCost: 2.8,
      timeToFirstDollar: 6.2,
      recurringPotential: 5.0,
      risk: 3.4,
      platformRuleExposure: 4.5,
      skillFit: 7.4,
    },
  },
  {
    seedId: "licensed_audio",
    title: "Licensed audio packs (royalty-safe beds, SFX, podcast intros)",
    lane: "digital",
    thesis:
      "Small catalog of original loops and stingers licensed for creators; requires clear rights metadata and no scraped content.",
    researchNote:
      "Crowded stock-audio market and higher production/legal overhead; weaker fit unless paired with video/book IP.",
    sourceTaskId: "rt_94aa96c8ced8",
    base: {
      demand: 6.4,
      competition: 8.0,
      startupCost: 5.8,
      timeToFirstDollar: 4.0,
      recurringPotential: 6.0,
      risk: 5.6,
      platformRuleExposure: 6.2,
      skillFit: 4.2,
    },
  },
  {
    seedId: "browser_extensions",
    title: "Niche browser extensions (Chrome / Edge) with freemium upsell",
    lane: "apps",
    thesis:
      "Tiny extensions that solve one workflow pain (vault sync hints, CC shortcuts, research capture) with optional paid tier.",
    researchNote:
      "Store policies and review friction are real; recurring potential good for B2B micro-tools Michael can ship and maintain.",
    sourceTaskId: "rt_94aa96c8ced8",
    base: {
      demand: 6.0,
      competition: 6.8,
      startupCost: 5.2,
      timeToFirstDollar: 5.0,
      recurringPotential: 7.2,
      risk: 5.4,
      platformRuleExposure: 8.2,
      skillFit: 8.8,
    },
  },
  {
    seedId: "niche_directories",
    title: "Niche directories & curated lists (SEO + sponsorship)",
    lane: "websites",
    thesis:
      "Hand-curated directories (tools for parents, agent stacks, indie video gear) monetized via featured listings—not scraped link farms.",
    researchNote:
      "Lower competition than broad affiliate hubs; Rick can maintain freshness; revenue lags vs digital SKUs.",
    sourceTaskId: "rt_94aa96c8ced8",
    base: {
      demand: 5.8,
      competition: 5.9,
      startupCost: 3.8,
      timeToFirstDollar: 4.8,
      recurringPotential: 6.8,
      risk: 3.6,
      platformRuleExposure: 5.5,
      skillFit: 8.2,
    },
  },
  {
    seedId: "niche_podcasts",
    title: "Niche podcasts (short-run series + newsletter spinoff)",
    lane: "podcast",
    thesis:
      "Focused audio series for one audience wedge with transcript repurposing to shorts and printables; slow path to first dollar.",
    researchNote:
      "Sponsorship-led upside but long runway; competes with video for production time unless episodes stay very short.",
    sourceTaskId: "rt_94aa96c8ced8",
    base: {
      demand: 6.0,
      competition: 7.6,
      startupCost: 4.0,
      timeToFirstDollar: 2.8,
      recurringPotential: 7.0,
      risk: 4.0,
      platformRuleExposure: 6.0,
      skillFit: 5.6,
    },
  },
  {
    seedId: "rick_built_tool_licensing",
    title: "Licensing Rick-built tools (white-label Hermes skills / CC modules)",
    lane: "apps",
    thesis:
      "License packaged agent workflows or control-center modules to small agencies under support caps—no open-core confusion.",
    researchNote:
      "Highest skill fit and recurring potential; demand unproven; needs legal packaging and clear tenant-isolation story.",
    sourceTaskId: "rt_94aa96c8ced8",
    base: {
      demand: 5.2,
      competition: 4.2,
      startupCost: 7.2,
      timeToFirstDollar: 3.0,
      recurringPotential: 9.2,
      risk: 6.4,
      platformRuleExposure: 4.0,
      skillFit: 9.8,
    },
  },
]);
