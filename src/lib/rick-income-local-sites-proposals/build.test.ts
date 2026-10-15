import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  buildLocalSiteProposals,
  defaultOutputDir,
  isFixtureOutreach,
} from "./build.ts";

test("defaultOutputDir uses generated-private for real outreach batch", () => {
  const repoRoot = "/repo";
  const priv = "/repo/rick/income/local-sites-proposals/config/outreach-batch.private.json";
  assert.equal(isFixtureOutreach(priv), false);
  assert.equal(
    defaultOutputDir(repoRoot, {}, priv),
    path.join(repoRoot, "rick/income/local-sites-proposals/generated-private"),
  );
  const fixture = "/repo/rick/income/local-sites-proposals/config/outreach-batch.fixture.json";
  assert.equal(
    defaultOutputDir(repoRoot, {}, fixture),
    path.join(repoRoot, "rick/income/local-sites-proposals/generated"),
  );
  assert.equal(defaultOutputDir(repoRoot, { RICK_LOCAL_SITES_PROPOSALS_OUT: "/tmp/x" }, priv), path.resolve("/tmp/x"));
});

test("buildLocalSiteProposals writes pricing and CAN-SPAM batch from fixture", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "local-sites-proposals-"));
  const fixture = path.join(process.cwd(), "rick/income/local-sites-demos/research/prospects.fixture.json");
  const out = path.join(root, "out");
  const result = buildLocalSiteProposals({
    repoRoot: root,
    researchPath: fixture,
    outputDir: out,
    senderPath: path.join(process.cwd(), "rick/income/local-sites-proposals/config/sender.fixture.json"),
    batchPath: path.join(process.cwd(), "rick/income/local-sites-proposals/config/outreach-batch.fixture.json"),
  });
  assert.equal(result.status, "OK");
  assert.ok(fs.existsSync(path.join(out, "pricing-test.json")));
  assert.ok(fs.existsSync(path.join(out, "batch-001-approval.md")));
  const batch = JSON.parse(fs.readFileSync(path.join(out, "batch-001.json"), "utf8"));
  assert.equal(batch.emails.length, 3);
  for (const e of batch.emails) {
    assert.equal(e.canSpamChecks.realSender, true);
    assert.equal(e.canSpamChecks.physicalAddress, true);
    assert.equal(e.canSpamChecks.optOutHonored, true);
    assert.equal(e.canSpamChecks.subjectNotMisleading, true);
  }
  fs.rmSync(root, { recursive: true, force: true });
});
