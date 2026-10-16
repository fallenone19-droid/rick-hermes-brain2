import { assertNoFixtureSignupUrl } from "../rick-income-owned-audience/cta";
import fs from "node:fs";
import path from "node:path";
import {
  loadResearchBundle,
  resolveResearchPath,
} from "../rick-income-local-sites-demos/build.ts";
import type { LocalSiteProspect } from "../rick-income-local-sites-demos/types.js";
import { defaultPricingTestMatrix } from "./pricing.js";
import {
  renderBatchApprovalMarkdown,
  renderOutreachEmail,
  renderProposalMarkdown,
} from "./render.js";
import type { BuildProposalsResult, CanSpamEmailDraft, OutreachBatchSpec, SenderProfile } from "./types.js";
import { LOCAL_SITES_PROPOSALS_ROADMAP_ITEM } from "./types.js";
import { validateOutreachBatch, validateSenderProfile } from "./validate.js";

export function resolveSenderPath(repoRoot: string, env: NodeJS.ProcessEnv = process.env): string {
  if (env.RICK_LOCAL_SITES_PROPOSALS_SENDER) {
    return path.resolve(env.RICK_LOCAL_SITES_PROPOSALS_SENDER);
  }
  const privatePath = path.join(
    repoRoot,
    "rick",
    "income",
    "local-sites-proposals",
    "config",
    "sender.private.json",
  );
  if (fs.existsSync(privatePath)) return privatePath;
  return path.join(
    repoRoot,
    "rick",
    "income",
    "local-sites-proposals",
    "config",
    "sender.fixture.json",
  );
}

export function resolveOutreachBatchPath(repoRoot: string, env: NodeJS.ProcessEnv = process.env): string {
  if (env.RICK_LOCAL_SITES_PROPOSALS_BATCH) {
    return path.resolve(env.RICK_LOCAL_SITES_PROPOSALS_BATCH);
  }
  const privatePath = path.join(
    repoRoot,
    "rick",
    "income",
    "local-sites-proposals",
    "config",
    "outreach-batch.private.json",
  );
  if (fs.existsSync(privatePath)) return privatePath;
  return path.join(
    repoRoot,
    "rick",
    "income",
    "local-sites-proposals",
    "config",
    "outreach-batch.fixture.json",
  );
}

export function isFixtureSender(senderPath: string): boolean {
  return path.basename(senderPath) === "sender.fixture.json";
}

export function isFixtureOutreach(batchPath: string): boolean {
  return path.basename(batchPath) === "outreach-batch.fixture.json";
}

/**
 * Fixture outputs go to `generated/` (tracked). Real prospect batches go to `generated-private/` (gitignored).
 */
export function defaultOutputDir(
  repoRoot: string,
  env: NodeJS.ProcessEnv = process.env,
  batchPath?: string,
): string {
  if (env.RICK_LOCAL_SITES_PROPOSALS_OUT) {
    return path.resolve(env.RICK_LOCAL_SITES_PROPOSALS_OUT);
  }
  const folder =
    batchPath && !isFixtureOutreach(batchPath) ? "generated-private" : "generated";
  return path.join(repoRoot, "rick", "income", "local-sites-proposals", folder);
}

export function loadSenderProfile(filePath: string): SenderProfile {
  const raw = JSON.parse(fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
  const checked = validateSenderProfile(raw);
  if (!checked.ok) throw new Error(checked.error);
  return checked.profile;
}

export function loadOutreachBatch(filePath: string): OutreachBatchSpec {
  const raw = JSON.parse(fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
  const checked = validateOutreachBatch(raw);
  if (!checked.ok) throw new Error(checked.error);
  return checked.batch;
}

function indexProspects(prospects: LocalSiteProspect[]): Map<string, LocalSiteProspect> {
  const map = new Map<string, LocalSiteProspect>();
  for (const p of prospects) map.set(p.prospectId, p);
  return map;
}

export function assertCanSpamReady(emails: CanSpamEmailDraft[]): void {
  for (const e of emails) {
    const c = e.canSpamChecks;
    if (!c.realSender || !c.physicalAddress || !c.optOutHonored || !c.subjectNotMisleading) {
      throw new Error(`CAN-SPAM checks failed for ${e.prospectId}`);
    }
  }
}

export function buildLocalSiteProposals(options: {
  repoRoot: string;
  researchPath?: string;
  senderPath?: string;
  batchPath?: string;
  outputDir?: string;
  taskId?: string;
  env?: NodeJS.ProcessEnv;
}): BuildProposalsResult {
  const env = options.env ?? process.env;
  const repoRoot = path.resolve(options.repoRoot);
  const researchPath = options.researchPath ?? resolveResearchPath(repoRoot, env);
  const senderPath = options.senderPath ?? resolveSenderPath(repoRoot, env);
  const batchPath = options.batchPath ?? resolveOutreachBatchPath(repoRoot, env);
  const outputDir = options.outputDir ?? defaultOutputDir(repoRoot, env, batchPath);

  try {
    const bundle = loadResearchBundle(researchPath);
    const sender = loadSenderProfile(senderPath);
    const batch = loadOutreachBatch(batchPath);
    const matrix = defaultPricingTestMatrix(options.taskId);
    const byId = indexProspects(bundle.prospects);

    const emails: CanSpamEmailDraft[] = [];
    const built: string[] = [];

    fs.mkdirSync(outputDir, { recursive: true });
    const proposalsDir = path.join(outputDir, "proposals");
    fs.mkdirSync(proposalsDir, { recursive: true });

    fs.writeFileSync(
      path.join(outputDir, "pricing-test.json"),
      JSON.stringify(matrix, null, 2) + "\n",
      "utf8",
    );
    built.push("pricing-test.json");

    for (const target of batch.targets) {
      const prospect = byId.get(target.prospectId);
      if (!prospect) throw new Error(`unknown prospectId in batch: ${target.prospectId}`);
      const proposalMd = renderProposalMarkdown(prospect, target, matrix);
      const proposalFile = path.join(proposalsDir, `${target.prospectId}.md`);
      assertNoFixtureSignupUrl(`proposal:${target.prospectId}`, proposalMd);
      fs.writeFileSync(proposalFile, proposalMd, "utf8");
      built.push(`proposals/${target.prospectId}.md`);

      const email = renderOutreachEmail(prospect, target, sender, matrix);
      emails.push(email);
    }

    assertCanSpamReady(emails);

    const batchJson = {
      schemaVersion: 1,
      roadmapItem: LOCAL_SITES_PROPOSALS_ROADMAP_ITEM,
      batchId: batch.batchId,
      status: batch.status,
      sendPolicy: batch.sendPolicy,
      builtAt: new Date().toISOString(),
      senderFile: path.basename(senderPath),
      researchFile: path.basename(researchPath),
      confidential: !isFixtureOutreach(batchPath) || !isFixtureSender(senderPath),
      emails,
    };

    const batchJsonPath = path.join(outputDir, `${batch.batchId}.json`);
    fs.writeFileSync(batchJsonPath, JSON.stringify(batchJson, null, 2) + "\n", "utf8");
    built.push(`${batch.batchId}.json`);

    const approvalMd = renderBatchApprovalMarkdown(batch.batchId, emails, matrix);
    const approvalPath = path.join(outputDir, `${batch.batchId}-approval.md`);
    fs.writeFileSync(approvalPath, approvalMd, "utf8");
    built.push(`${batch.batchId}-approval.md`);

    const manifest = {
      schemaVersion: 1,
      roadmapItem: LOCAL_SITES_PROPOSALS_ROADMAP_ITEM,
      builtAt: batchJson.builtAt,
      batchId: batch.batchId,
      outputDir: path.relative(repoRoot, outputDir),
      files: built,
      sendPolicy: "rick_never_sends",
    };
    fs.writeFileSync(
      path.join(outputDir, "manifest.json"),
      JSON.stringify(manifest, null, 2) + "\n",
      "utf8",
    );
    built.push("manifest.json");

    return { status: "OK", outputDir, batchId: batch.batchId, built };
  } catch (e) {
    return {
      status: "FAIL",
      outputDir,
      batchId: null,
      built: [],
      error: e instanceof Error ? e.message : String(e),
    };
  }
}
