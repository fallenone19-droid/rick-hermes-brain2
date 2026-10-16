import { readFileSync } from "node:fs";
import path from "node:path";
import { renderIndexHtml } from "../rick-income-local-sites-demos/render";
import type { LocalSiteProspect } from "../rick-income-local-sites-demos/types";
import { defaultPricingTestMatrix } from "../rick-income-local-sites-proposals/pricing";
import { renderProposalMarkdown } from "../rick-income-local-sites-proposals/render";
import type { OutreachTarget } from "../rick-income-local-sites-proposals/types";
import { DEFAULT_ETSY_DRAFT_SPECS } from "../rick-income-etsy-gate/contracts";
import { buildSingleEtsyDraft } from "../rick-income-etsy-gate/pipeline";
import { buildEtsyListingDraft, buildTptListingDraft } from "../rick-kids-printables/marketplace-packaging";
import { DEFAULT_DRAFT_PACKS } from "../rick-kids-printables/contracts";
import { appendOwnedAudienceCta, descriptionIncludesOwnedAudienceCta } from "./cta";
import type { ProductCtaAuditRow } from "./contracts";
import { PRODUCT_CTA_REGISTRY } from "./registry";

function row(
  productKind: ProductCtaAuditRow["productKind"],
  productId: string,
  pass: boolean,
  detail: string,
): ProductCtaAuditRow {
  return { productKind, productId, pass, detail };
}

/**
 * Sample in-memory listing copy from each income pipeline (no live paths).
 */
function loadFixtureProspect(repoRoot: string): LocalSiteProspect {
  const raw = JSON.parse(
    readFileSync(
      path.join(
        repoRoot,
        "rick/income/local-sites-demos/research/prospects.fixture.json",
      ),
      "utf8",
    ),
  );
  return raw.prospects[0] as LocalSiteProspect;
}

function loadFixtureOutreachTarget(repoRoot: string): OutreachTarget {
  const raw = JSON.parse(
    readFileSync(
      path.join(
        repoRoot,
        "rick/income/local-sites-proposals/config/outreach-batch.fixture.json",
      ),
      "utf8",
    ),
  );
  return raw.targets[0] as OutreachTarget;
}

export function auditIncomeProductCtas(repoRoot?: string): ProductCtaAuditRow[] {
  const root = repoRoot ?? process.cwd();
  const results: ProductCtaAuditRow[] = [];

  for (const pack of DEFAULT_DRAFT_PACKS) {
    const etsy = buildEtsyListingDraft({
      title: pack.title,
      subtitle: pack.subtitle,
      theme: pack.theme,
      pageCount: pack.worksheetPages + pack.activityPages,
    });
    const tpt = buildTptListingDraft({
      title: pack.title,
      subtitle: pack.subtitle,
      theme: pack.theme,
      pageCount: pack.worksheetPages + pack.activityPages,
    });
    const pass =
      descriptionIncludesOwnedAudienceCta(etsy.description) &&
      descriptionIncludesOwnedAudienceCta(tpt.description);
    results.push(
      row(
        "kids_printables",
        pack.theme,
        pass,
        pass ? "Etsy+TPT descriptions include list CTA" : "Missing list CTA in marketplace draft",
      ),
    );
  }

  for (const spec of DEFAULT_ETSY_DRAFT_SPECS) {
    const built = buildSingleEtsyDraft({ spec, now: new Date("2026-10-16T12:00:00.000Z") });
    const outline = built.draft.listing.descriptionOutline.join("\n");
    const readme = built.files.find((f) => f.relPath === "README.txt");
    const readmeOk = readme
      ? descriptionIncludesOwnedAudienceCta(readme.content)
      : false;
    const pass =
      descriptionIncludesOwnedAudienceCta(outline) && readmeOk;
    results.push(
      row(
        "etsy_gate",
        spec.nicheKey,
        pass,
        pass
          ? "Listing outline + README include list CTA"
          : "Etsy gate draft missing list CTA",
      ),
    );
  }

  const puzzleSnippet = appendOwnedAudienceCta(
    "Sunny Puzzle Garden — store listing blurb (fixture).",
    { productKind: "kids_puzzle_template", productId: "sunny_puzzle_garden" },
  );
  results.push(
    row(
      "kids_puzzle_template",
      "sunny_puzzle_garden",
      descriptionIncludesOwnedAudienceCta(puzzleSnippet),
      "Store blurb snippet",
    ),
  );

  const activityBlurb = appendOwnedAudienceCta(
    "Activity book — KDP description stub (fixture).",
    { productKind: "activity_book", productId: "default_pipeline" },
  );
  results.push(
    row(
      "activity_book",
      "default_pipeline",
      descriptionIncludesOwnedAudienceCta(activityBlurb),
      "KDP blurb stub",
    ),
  );

  const demoHtml = renderIndexHtml(loadFixtureProspect(root));
  results.push(
    row(
      "local_site_demo",
      "fixture_batch",
      descriptionIncludesOwnedAudienceCta(demoHtml),
      "Demo index.html footer includes list CTA",
    ),
  );

  const proposalMd = renderProposalMarkdown(
    loadFixtureProspect(root),
    loadFixtureOutreachTarget(root),
    defaultPricingTestMatrix(),
  );
  results.push(
    row(
      "local_site_proposal",
      "batch_001",
      descriptionIncludesOwnedAudienceCta(proposalMd),
      "Proposal markdown includes list CTA",
    ),
  );

  const registryIds = new Set(
    PRODUCT_CTA_REGISTRY.map((e) => `${e.productKind}:${e.productId}`),
  );
  const auditedIds = new Set(results.map((r) => `${r.productKind}:${r.productId}`));
  for (const id of registryIds) {
    if (!auditedIds.has(id)) {
      const [productKind, productId] = id.split(":");
      results.push(
        row(
          productKind as ProductCtaAuditRow["productKind"],
          productId,
          false,
          "Registry entry has no audit sample",
        ),
      );
    }
  }

  return results;
}

export function allCtaAuditsPass(rows: ProductCtaAuditRow[]): boolean {
  return rows.length > 0 && rows.every((r) => r.pass);
}

export function defaultRepoAudienceConfigPath(repoRoot: string): string {
  return path.join(
    repoRoot,
    "rick",
    "income",
    "owned-audience",
    "config",
    "list.fixture.json",
  );
}
