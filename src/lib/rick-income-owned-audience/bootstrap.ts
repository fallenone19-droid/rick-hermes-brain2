import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { allCtaAuditsPass, auditIncomeProductCtas } from "./audit";
import {
  DEFAULT_FIXTURE_LIST,
  OWNED_AUDIENCE_SAFETY,
  OWNED_AUDIENCE_SCHEMA,
  ROADMAP_ITEM,
  type OwnedAudienceBootstrapRun,
  type OwnedAudienceListSpec,
} from "./contracts";
import {
  buildNewsletterIssueDraft,
  buildWelcomeNewsletterIssue,
} from "./newsletter-draft";
import { PRODUCT_CTA_REGISTRY } from "./registry";

export type RunOwnedAudienceBootstrapOpts = {
  repoRoot: string;
  outputRoot: string;
  taskId?: string | null;
  list?: OwnedAudienceListSpec;
  now?: Date;
};

function newRunId(): string {
  return `oab_${randomBytes(8).toString("hex")}`;
}

export function runOwnedAudienceBootstrap(
  opts: RunOwnedAudienceBootstrapOpts,
): OwnedAudienceBootstrapRun {
  const now = opts.now ?? new Date();
  const list = opts.list ?? DEFAULT_FIXTURE_LIST;
  const ctaAudit = auditIncomeProductCtas(opts.repoRoot);
  const ctaAuditPass = allCtaAuditsPass(ctaAudit);
  if (!ctaAuditPass) {
    const failed = ctaAudit.filter((r) => !r.pass);
    throw new Error(
      `Owned-audience CTA audit FAIL (${failed.length}): ${failed
        .map((f) => `${f.productKind}/${f.productId}`)
        .join(", ")}`,
    );
  }

  const welcome = buildWelcomeNewsletterIssue(list, now);
  const templateIssue = buildNewsletterIssueDraft({
    issueNumber: 0,
    theme: "TEMPLATE — copy for future issues",
    list,
    featuredProducts: [],
    now,
  });

  const run: OwnedAudienceBootstrapRun = {
    schemaVersion: 1,
    kind: OWNED_AUDIENCE_SCHEMA,
    runId: newRunId(),
    roadmapItem: ROADMAP_ITEM,
    newsletterDraftRoadmapItem: "income-newsletter-draft",
    taskId: opts.taskId ?? null,
    list,
    newsletterIssues: [welcome, templateIssue],
    productRegistry: [...PRODUCT_CTA_REGISTRY],
    ctaAudit,
    ctaAuditPass,
    outputRootRel: path.relative(opts.repoRoot, opts.outputRoot) || ".",
    safety: OWNED_AUDIENCE_SAFETY,
    createdAt: now.toISOString(),
  };

  writeBootstrapOutput(opts.outputRoot, run);
  return run;
}

export function writeBootstrapOutput(
  outputRoot: string,
  run: OwnedAudienceBootstrapRun,
): void {
  fs.mkdirSync(outputRoot, { recursive: true });
  fs.mkdirSync(path.join(outputRoot, "newsletter-drafts"), { recursive: true });

  fs.writeFileSync(
    path.join(outputRoot, "audience-manifest.json"),
    JSON.stringify(run.list, null, 2) + "\n",
    "utf8",
  );
  fs.writeFileSync(
    path.join(outputRoot, "product-cta-registry.json"),
    JSON.stringify(
      {
        schemaVersion: 1,
        roadmapItem: run.roadmapItem,
        entries: run.productRegistry,
      },
      null,
      2,
    ) + "\n",
    "utf8",
  );
  fs.writeFileSync(
    path.join(outputRoot, "product-cta-audit.json"),
    JSON.stringify(
      {
        schemaVersion: 1,
        pass: run.ctaAuditPass,
        rows: run.ctaAudit,
        checkedAt: run.createdAt,
      },
      null,
      2,
    ) + "\n",
    "utf8",
  );
  fs.writeFileSync(
    path.join(outputRoot, "pipeline-run.json"),
    JSON.stringify(run, null, 2) + "\n",
    "utf8",
  );

  const welcome = run.newsletterIssues.find((i) => i.issueNumber === 1);
  if (welcome) {
    fs.writeFileSync(
      path.join(outputRoot, "newsletter-drafts", "welcome-issue-001.md"),
      welcome.markdown + "\n",
      "utf8",
    );
  }
  const template = run.newsletterIssues.find((i) => i.issueNumber === 0);
  if (template) {
    fs.writeFileSync(
      path.join(outputRoot, "newsletter-drafts", "issue-template.md"),
      template.markdown + "\n",
      "utf8",
    );
  }
}
