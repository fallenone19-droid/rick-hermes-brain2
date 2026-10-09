#!/usr/bin/env npx tsx
/**
 * Smoke: PC merge wake fixes — origin bin, draft publish helper, auto-dispatch
 * PASS_NOTHING_PENDING + wake worktree, post-merge auto-sync pins.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_ORIGIN_BIN,
  ensurePrPublished,
  resolveOriginBin,
  runOrigin,
} from "../src/lib/rick-discord-human-gate";

function pass(m: string): void {
  console.log(`PASS ${m}`);
}

async function main(): Promise<void> {
  const pinned = resolveOriginBin({
    RICK_ORIGIN_BIN: "/tmp/rick-fake-origin",
  } as NodeJS.ProcessEnv);
  assert.equal(pinned.bin, "/tmp/rick-fake-origin");
  assert.equal(pinned.method, "RICK_ORIGIN_BIN");
  assert.equal(DEFAULT_ORIGIN_BIN, "/home/omni/.local/bin/origin");
  pass("resolveOriginBin pin");

  const missing = runOrigin(["pr", "view", "1"], {
    cwd: process.cwd(),
    env: { ...process.env, RICK_ORIGIN_BIN: "/tmp/definitely-missing-origin" },
  });
  assert.equal(missing.code, 127);
  assert.match(missing.stderr, /ORIGIN_BIN_MISSING/);
  pass("runOrigin missing bin → 127 + ORIGIN_BIN_MISSING");

  // Contract: never request --json isDraft (PC Origin rejects unknown field).
  const originBinSrc = fs.readFileSync(
    path.join(process.cwd(), "src/lib/rick-discord-human-gate/origin-bin.ts"),
    "utf8",
  );
  assert.match(originBinSrc, /\["pr", "view".*"--json", "status"\]/s);
  assert.doesNotMatch(originBinSrc, /"--json", "status,isDraft"/);
  assert.doesNotMatch(originBinSrc, /"--json", "[^"]*isDraft[^"]*"/);
  const mergeSrc = fs.readFileSync(
    path.join(
      process.cwd(),
      "src/lib/rick-discord-human-gate/approved-resume-merge.ts",
    ),
    "utf8",
  );
  assert.match(mergeSrc, /"headSha,status,baseSha"/);
  assert.doesNotMatch(mergeSrc, /"headSha,status,baseSha,isDraft"/);
  assert.doesNotMatch(mergeSrc, /"--json",\s*"[^"]*isDraft[^"]*"/);
  pass("origin pr view uses status only (no isDraft field)");

  // Live Origin CLI: status-only draft detection (open / draft / merged).
  const real = resolveOriginBin();
  if (real.exists) {
    const openView = runOrigin(
      ["pr", "view", "451", "--json", "status"],
      { cwd: process.cwd() },
    );
    assert.equal(openView.code, 0, openView.stderr);
    const openJ = JSON.parse(openView.stdout) as { status?: string };
    assert.ok(
      ["open", "merged", "closed", "draft"].includes(
        String(openJ.status || "").toLowerCase(),
      ),
    );
    assert.ok(!("isDraft" in openJ));
    pass(`live origin pr view 451 status=${openJ.status} (no isDraft key)`);

    const draftView = runOrigin(
      ["pr", "view", "443", "--json", "status"],
      { cwd: process.cwd() },
    );
    assert.equal(draftView.code, 0, draftView.stderr);
    const draftJ = JSON.parse(draftView.stdout) as { status?: string };
    assert.equal(String(draftJ.status || "").toLowerCase(), "draft");
    pass("live origin pr view 443 status=draft");

    const pub = ensurePrPublished({ repoDir: process.cwd(), prNumber: 450 });
    assert.equal(pub.ok, true);
    assert.equal(pub.wasDraft, false);
    assert.match(pub.detail, /status=merged|PR_ALREADY_PUBLISHED/);
    pass("ensurePrPublished on merged PR450 via status only");

    // Open PR must not be treated as draft.
    const pubOpen = ensurePrPublished({
      repoDir: process.cwd(),
      prNumber: 451,
    });
    assert.equal(pubOpen.ok, true);
    assert.equal(pubOpen.wasDraft, false);
    pass("ensurePrPublished on open/non-draft PR451 wasDraft=false");
  } else {
    pass("ensurePrPublished skipped (no origin in this environment)");
  }

  const complete = fs.readFileSync(
    path.join(
      process.cwd(),
      "src/lib/rick-discord-human-gate/complete-auto-submit.ts",
    ),
    "utf8",
  );
  assert.match(complete, /PR_PUBLISHED_BEFORE_GATE_MINT|ensurePrPublished/);
  assert.match(complete, /pc_merge_will_publish_first/);
  pass("gate mint publishes when origin available; else PC merge publishes");

  const wake = fs.readFileSync(
    path.join(process.cwd(), "scripts", "rick-controller-wake-once.ps1"),
    "utf8",
  );
  assert.match(wake, /RICK_ORIGIN_BIN/);
  assert.match(wake, /\/home\/omni\/\.local\/bin\/origin/);
  assert.match(wake, /RICK_POST_APPROVE_AUTO_SYNC_DIR/);
  assert.match(wake, /POST_APPROVE_AUTO_SYNC_QUEUED=YES/);
  assert.match(wake, /MERGED_AND_CONSUMED/);
  assert.match(wake, /Drain-RickPostApproveAutoSyncQueue|DrainAutoSyncAfterUnlock/);
  pass("wake pins origin + auto-sync drain after merge");

  const ad = fs.readFileSync(
    path.join(process.cwd(), "scripts", "rick-discord-auto-dispatch-gates.ps1"),
    "utf8",
  );
  assert.match(ad, /PASS_NOTHING_PENDING/);
  assert.match(ad, /WakeWorktree/);
  assert.match(ad, /\.rick-controller-wake-run/);
  pass("auto-dispatch PASS_NOTHING_PENDING + wake worktree");

  console.log("ALL PASS rick-pc-merge-wake-fixes-smoke");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
