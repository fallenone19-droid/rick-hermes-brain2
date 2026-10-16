import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { allCtaAuditsPass, auditIncomeProductCtas } from "./audit";
import { runOwnedAudienceBootstrap } from "./bootstrap";
import { appendOwnedAudienceCta, descriptionIncludesOwnedAudienceCta } from "./cta";
import { ROADMAP_ITEM, OWNED_AUDIENCE_SAFETY } from "./contracts";
import { buildWelcomeNewsletterIssue } from "./newsletter-draft";

test("newsletter draft is markdown only with send disabled", () => {
  const issue = buildWelcomeNewsletterIssue();
  assert.equal(issue.status, "DRAFT_NOT_SENT");
  assert.equal(issue.safety.sendNewsletter, "DISABLED");
  assert.match(issue.markdown, /DRAFT_NOT_SENT/);
  assert.match(issue.markdown, /owned-audience-cta-v1/);
});

test("CTA append is idempotent", () => {
  const once = appendOwnedAudienceCta("Hello product.", {
    productKind: "etsy_gate",
    productId: "test",
  });
  const twice = appendOwnedAudienceCta(once, {
    productKind: "etsy_gate",
    productId: "test",
  });
  assert.equal(once, twice);
  assert.equal(descriptionIncludesOwnedAudienceCta(once), true);
});

test("income product CTA audit passes for wired pipelines", () => {
  const rows = auditIncomeProductCtas();
  assert.equal(allCtaAuditsPass(rows), true);
});

test("bootstrap writes manifest and newsletter drafts to temp dir", () => {
  const repoRoot = path.resolve(path.join(import.meta.dirname, "../../.."));
  const dir = mkdtempSync(path.join(tmpdir(), "oab-test-"));
  const run = runOwnedAudienceBootstrap({
    repoRoot,
    outputRoot: dir,
    taskId: "rt_d829090e0e92",
    now: new Date("2026-10-16T14:00:00.000Z"),
  });
  assert.equal(run.roadmapItem, ROADMAP_ITEM);
  assert.equal(run.safety.espSync, OWNED_AUDIENCE_SAFETY.espSync);
  assert.ok(existsSync(path.join(dir, "audience-manifest.json")));
  assert.ok(existsSync(path.join(dir, "newsletter-drafts", "welcome-issue-001.md")));
  const manifest = JSON.parse(
    readFileSync(path.join(dir, "audience-manifest.json"), "utf8"),
  );
  assert.equal(manifest.signupUrlKind, "FIXTURE");
});
