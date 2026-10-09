#!/usr/bin/env npx tsx
/**
 * Smoke: Origin draft detection uses status only (not isDraft).
 * Proven against live `origin pr view --json status`.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  ensurePrPublished,
  resolveOriginBin,
  runOrigin,
} from "../src/lib/rick-discord-human-gate";

function pass(m: string): void {
  console.log(`PASS ${m}`);
}

async function main(): Promise<void> {
  const originBin = fs.readFileSync(
    path.join(process.cwd(), "src/lib/rick-discord-human-gate/origin-bin.ts"),
    "utf8",
  );
  const merge = fs.readFileSync(
    path.join(
      process.cwd(),
      "src/lib/rick-discord-human-gate/approved-resume-merge.ts",
    ),
    "utf8",
  );
  assert.doesNotMatch(originBin, /"--json", "status,isDraft"/);
  assert.doesNotMatch(originBin, /"--json", "[^"]*isDraft[^"]*"/);
  assert.match(originBin, /status !== "draft"/);
  assert.doesNotMatch(merge, /"headSha,status,baseSha,isDraft"/);
  assert.match(merge, /"headSha,status,baseSha"/);
  pass("source: status-only JSON fields");

  const real = resolveOriginBin();
  assert.equal(real.exists, true, "origin CLI required for this smoke");

  const cases: Array<{ pr: number; expect: string }> = [
    { pr: 443, expect: "draft" },
    { pr: 450, expect: "merged" },
    { pr: 451, expect: "open" }, // may become merged; accept open|merged
  ];
  for (const c of cases) {
    const view = runOrigin(["pr", "view", String(c.pr), "--json", "status"], {
      cwd: process.cwd(),
    });
    assert.equal(view.code, 0, `pr ${c.pr}: ${view.stderr}`);
    assert.doesNotMatch(view.stderr, /Unknown JSON field/);
    const j = JSON.parse(view.stdout) as { status?: string };
    assert.ok(!("isDraft" in j), "status-only response must omit isDraft");
    const st = String(j.status || "").toLowerCase();
    if (c.pr === 451) {
      assert.ok(
        st === "open" || st === "merged" || st === "closed",
        `PR451 unexpected status=${st}`,
      );
    } else {
      assert.equal(st, c.expect, `PR${c.pr} status`);
    }
    pass(`live origin pr view ${c.pr} status=${st}`);
  }

  // ensurePrPublished must not fail with Unknown JSON field(s): isDraft
  const pubMerged = ensurePrPublished({
    repoDir: process.cwd(),
    prNumber: 450,
  });
  assert.equal(pubMerged.ok, true);
  assert.equal(pubMerged.wasDraft, false);
  assert.doesNotMatch(pubMerged.detail, /Unknown JSON field/);
  assert.doesNotMatch(pubMerged.origin_stderr, /Unknown JSON field/);
  pass("ensurePrPublished merged PR450 ok via status");

  const pubOpen = ensurePrPublished({
    repoDir: process.cwd(),
    prNumber: 451,
  });
  assert.equal(pubOpen.ok, true);
  assert.equal(pubOpen.wasDraft, false);
  assert.doesNotMatch(pubOpen.origin_stderr, /Unknown JSON field/);
  pass("ensurePrPublished PR451 wasDraft=false (not treated as draft)");

  // Draft PR: wasDraft=true path — do NOT call origin pr ready (would mutate).
  // Instead verify status parse classifies draft correctly via a dry view.
  const draftView = runOrigin(["pr", "view", "443", "--json", "status"], {
    cwd: process.cwd(),
  });
  const draftJ = JSON.parse(draftView.stdout) as { status?: string };
  assert.equal(String(draftJ.status || "").toLowerCase(), "draft");
  pass("draft PR443 status=draft (publish path would call origin pr ready)");

  console.log("ORIGIN_PR_STATUS_DRAFT_SMOKE=PASS");
  console.log("DRAFT_STATUS_VALUE=draft");
  console.log("ISDRAFT_JSON_FIELD=FORBIDDEN");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
