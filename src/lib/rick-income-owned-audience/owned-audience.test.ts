import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, existsSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { allCtaAuditsPass, auditIncomeProductCtas, judgeProducedCopy } from "./audit";
import { runOwnedAudienceBootstrap } from "./bootstrap";
import { FIXTURE_SIGNUP_RE, activeOwnedAudienceList, appendOwnedAudienceCta, assertNoFixtureSignupUrl, descriptionIncludesOwnedAudienceCta } from "./cta";
import { DEFAULT_FIXTURE_LIST } from "./contracts";
import { ROADMAP_ITEM, OWNED_AUDIENCE_SAFETY } from "./contracts";
import { buildWelcomeNewsletterIssue } from "./newsletter-draft";

test("newsletter draft is markdown only with send disabled", () => {
  const issue = buildWelcomeNewsletterIssue();
  assert.equal(issue.status, "DRAFT_NOT_SENT");
  assert.equal(issue.safety.sendNewsletter, "DISABLED");
  assert.match(issue.markdown, /DRAFT_NOT_SENT/);
  assert.match(issue.markdown, /owned-audience-cta-v1/);
});

/** Run a test with HERMES_HOME pointed at a temp folder, with or without a real list configured. */
function withHermes(list: Record<string, unknown> | null, fn: () => void): void {
  const dir = mkdtempSync(path.join(tmpdir(), "oa-hermes-"));
  const prev = process.env.HERMES_HOME;
  process.env.HERMES_HOME = dir;
  try {
    if (list) {
      mkdirSync(path.join(dir, "rick-owned-audience"), { recursive: true });
      writeFileSync(path.join(dir, "rick-owned-audience", "list.json"), JSON.stringify(list));
    }
    fn();
  } finally {
    if (prev === undefined) delete process.env.HERMES_HOME;
    else process.env.HERMES_HOME = prev;
    rmSync(dir, { recursive: true, force: true });
  }
}
const REAL_LIST = { listId: "shop", displayName: "Rick shop updates", signupUrl: "https://lists.example.com/join/rick-shop", signupUrlKind: "LIVE" };

test("with no real signup page there is no list, and finished copy carries no signup link at all", () => {
  withHermes(null, () => {
    assert.equal(activeOwnedAudienceList(), null);
    assert.equal(appendOwnedAudienceCta("Hello product.", { productKind: "etsy_gate", productId: "t" }), "Hello product.");
  });
});

test("a fixture or .invalid signup link never counts as a real list", () => {
  withHermes({ ...REAL_LIST, signupUrl: DEFAULT_FIXTURE_LIST.signupUrl }, () => assert.equal(activeOwnedAudienceList(), null));
  withHermes({ ...REAL_LIST, signupUrlKind: "FIXTURE" }, () => assert.equal(activeOwnedAudienceList(), null));
  withHermes({ ...REAL_LIST, signupUrl: "https://lists.somewhere.invalid/join" }, () => assert.equal(activeOwnedAudienceList(), null));
  withHermes({ ...REAL_LIST, signupUrl: "http://insecure.example.com/join" }, () => assert.equal(activeOwnedAudienceList(), null));
});

test("with a real list, the CTA is appended once (idempotent) and detected", () => {
  withHermes(REAL_LIST, () => {
    const once = appendOwnedAudienceCta("Hello product.", { productKind: "etsy_gate", productId: "test" });
    const twice = appendOwnedAudienceCta(once, { productKind: "etsy_gate", productId: "test" });
    assert.equal(once, twice);
    assert.match(once, /lists\.example\.com\/join\/rick-shop/);
    assert.equal(descriptionIncludesOwnedAudienceCta(once), true);
  });
});

test("the guard refuses a draft that holds a fixture signup link", () => {
  assert.throws(() => assertNoFixtureSignupUrl("listing", `Sign up: ${DEFAULT_FIXTURE_LIST.signupUrl}`), /FIXTURE_SIGNUP_URL_IN_DRAFT/);
  assert.doesNotThrow(() => assertNoFixtureSignupUrl("listing", "Sign up: https://lists.example.com/join"));
  assert.ok(FIXTURE_SIGNUP_RE.test(DEFAULT_FIXTURE_LIST.signupUrl));
});

test("audit with no real list: every real producer's output has no signup link and no fixture link", () => {
  withHermes(null, () => {
    const rows = auditIncomeProductCtas();
    assert.equal(rows.length, 6, JSON.stringify(rows));
    for (const r of rows) assert.equal(r.pass, true, `${r.productKind}: ${r.detail}`);
    assert.match(rows[0].detail, /no signup page exists yet/);
  });
});

test("audit with a real list: every real producer's copy carries the real link", () => {
  withHermes(REAL_LIST, () => {
    const rows = auditIncomeProductCtas();
    for (const r of rows) {
      assert.equal(r.pass, true, `${r.productKind}: ${r.detail}`);
      assert.match(r.detail, /real list link/);
    }
  });
});

test("the judge catches each way a producer can be wrong", () => {
  const cta = (url: string) => `copy\n${"owned-audience-cta-v1"}\nSign up: ${url}`;
  withHermes(REAL_LIST, () => {
    const ok = judgeProducedCopy("etsy_gate", "x", [{ rel: "drafts/a/listing-draft.json", text: cta(REAL_LIST.signupUrl) }]);
    assert.equal(ok.pass, true);
    const missing = judgeProducedCopy("etsy_gate", "x", [{ rel: "drafts/a/listing-draft.json", text: "no call to action here" }]);
    assert.equal(missing.pass, false);
    assert.match(missing.detail, /lack the call to action/);
    const leak = judgeProducedCopy("etsy_gate", "x", [{ rel: "drafts/a/listing-draft.json", text: cta(DEFAULT_FIXTURE_LIST.signupUrl) }]);
    assert.equal(leak.pass, false);
    assert.match(leak.detail, /fixture signup link/);
    assert.equal(judgeProducedCopy("etsy_gate", "x", []).pass, false, "a producer that wrote nothing cannot pass");
  });
  withHermes(null, () => {
    const fake = judgeProducedCopy("etsy_gate", "x", [{ rel: "drafts/a/README.txt", text: cta("https://lists.example.com/join") }]);
    assert.equal(fake.pass, false);
    assert.match(fake.detail, /no real list is configured/);
  });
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
  assert.equal(run.ctaAuditPass, true);
});
