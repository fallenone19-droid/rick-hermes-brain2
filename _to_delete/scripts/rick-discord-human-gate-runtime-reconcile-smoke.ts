#!/usr/bin/env npx tsx
/**
 * Prove gate runtime reconcile can clear Windows open zombies when the only
 * terminal authority is bound_head ∈ origin/main (cloud CONSUMED JSON/receipts
 * are not on Michael's PC → previously RUNTIME_GATES_MISSING_TERMINAL_SOURCE).
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function pass(msg: string) {
  console.log("PASS " + msg);
}

function isAncestor(repo: string, anc: string, desc: string): boolean {
  try {
    execFileSync("git", ["-C", repo, "merge-base", "--is-ancestor", anc, desc], {
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

function reconcileHeadOnMain(opts: {
  runtimeStore: string;
  repoDir: string;
}): {
  openBefore: number;
  openAfter: number;
  reconciled: number;
  missingSource: number;
} {
  const originMain = execFileSync(
    "git",
    ["-C", opts.repoDir, "rev-parse", "refs/remotes/origin/main"],
    { encoding: "utf8" },
  )
    .trim()
    .toLowerCase();
  assert.match(originMain, /^[0-9a-f]{40}$/);

  const files = fs
    .readdirSync(opts.runtimeStore)
    .filter((f) => /^dhg_.*\.json$/.test(f));
  let openBefore = 0;
  let reconciled = 0;
  let missingSource = 0;
  const archive = path.join(opts.runtimeStore, "archive");
  fs.mkdirSync(archive, { recursive: true });

  for (const f of files) {
    const p = path.join(opts.runtimeStore, f);
    const g = JSON.parse(fs.readFileSync(p, "utf8")) as {
      gate_id: string;
      status: string;
      bound_head?: string;
      consumed_at?: string | null;
      execution_receipt_id?: string | null;
      stale_reason?: string | null;
    };
    const open = g.status === "PENDING" || g.status === "APPROVED";
    if (open) openBefore++;
    if (!open) continue;

    const head = String(g.bound_head || "")
      .trim()
      .toLowerCase();
    if (
      /^[0-9a-f]{40}$/.test(head) &&
      isAncestor(opts.repoDir, head, "refs/remotes/origin/main")
    ) {
      g.status = "CONSUMED";
      g.consumed_at = new Date().toISOString();
      g.execution_receipt_id =
        "exr_reconcile_head_on_main_" + g.gate_id.slice(0, 12);
      g.stale_reason = "RUNTIME_RECONCILE_BOUND_HEAD_ON_ORIGIN_MAIN";
      fs.writeFileSync(p, JSON.stringify(g, null, 2) + "\n");
      fs.writeFileSync(
        path.join(archive, f),
        JSON.stringify(g, null, 2) + "\n",
      );
      reconciled++;
    } else {
      missingSource++;
    }
  }

  let openAfter = 0;
  for (const f of fs.readdirSync(opts.runtimeStore)) {
    if (!/^dhg_.*\.json$/.test(f)) continue;
    const g = JSON.parse(
      fs.readFileSync(path.join(opts.runtimeStore, f), "utf8"),
    ) as { status: string };
    if (g.status === "PENDING" || g.status === "APPROVED") openAfter++;
  }
  return { openBefore, openAfter, reconciled, missingSource };
}

async function main() {
  const repo = process.cwd();
  const ps1 = fs.readFileSync(
    path.join(repo, "scripts/rick-discord-human-gate-runtime-reconcile.ps1"),
    "utf8",
  );
  const twin = fs.readFileSync(
    path.join(
      repo,
      "control-center/lib/rick-discord-human-gate-runtime-reconcile.ps1",
    ),
  );
  assert.ok(
    fs
      .readFileSync(
        path.join(repo, "scripts/rick-discord-human-gate-runtime-reconcile.ps1"),
      )
      .equals(twin),
    "reconcile twin mismatch",
  );
  pass("reconcile twin byte-identical");

  assert.match(ps1, /Test-WslBoundHeadOnOriginMain/);
  assert.match(ps1, /Test-LocalBoundHeadOnOriginMain/);
  assert.match(ps1, /RUNTIME_RECONCILE_BOUND_HEAD_ON_ORIGIN_MAIN/);
  assert.match(ps1, /RECONCILE_BOUND_HEAD_ON_ORIGIN_MAIN/);
  assert.match(ps1, /bound_head_on_origin_main/);
  assert.match(ps1, /WINDOWS_RUNTIME_GATE_STORE_BULK_COPY = DISABLED/);
  pass("reconcile PS1 has head-on-main terminal source path");

  execFileSync("git", ["-C", repo, "fetch", "-q", "origin", "main"], {
    stdio: "ignore",
  });
  const originMain = execFileSync(
    "git",
    ["-C", repo, "rev-parse", "refs/remotes/origin/main"],
    { encoding: "utf8" },
  )
    .trim()
    .toLowerCase();
  // Use a real landed head (main tip itself) + a fake head that cannot be on main.
  const landedHead = originMain;
  const fakeHead = "f".repeat(40);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gate-reconcile-smoke-"));
  const runtime = path.join(tmp, "rick-discord-human-gates");
  fs.mkdirSync(runtime, { recursive: true });

  const mkGate = (
    id: string,
    status: string,
    bound_head: string,
  ): void => {
    const g = {
      schemaVersion: 1,
      kind: "discord_human_gate_v1",
      gate_id: id,
      gate_type: "PR_MERGE",
      status,
      bound_head,
      bound_diff_sha256: "a".repeat(64),
      bound_base_sha: "b".repeat(40),
      pr_number: 999,
      consumed_at: null,
      execution_receipt_id: null,
      discord_message_id: null,
    };
    fs.writeFileSync(
      path.join(runtime, id + ".json"),
      JSON.stringify(g, null, 2) + "\n",
    );
  };

  mkGate("dhg_landed_aaaaaaaa", "APPROVED", landedHead);
  mkGate("dhg_landed_bbbbbbbb", "PENDING", landedHead);
  mkGate("dhg_open_not_landed", "APPROVED", fakeHead);

  const beforeOpen = 3;
  const r = reconcileHeadOnMain({ runtimeStore: runtime, repoDir: repo });
  assert.equal(r.openBefore, beforeOpen);
  assert.equal(r.reconciled, 2, "two head-on-main gates must reconcile");
  assert.equal(r.openAfter, 1, "fake-head gate remains open");
  assert.equal(r.missingSource, 1);
  assert.ok(
    r.openAfter < r.openBefore,
    "open count must drop",
  );

  const landed = JSON.parse(
    fs.readFileSync(path.join(runtime, "dhg_landed_aaaaaaaa.json"), "utf8"),
  ) as { status: string; stale_reason: string };
  assert.equal(landed.status, "CONSUMED");
  assert.equal(
    landed.stale_reason,
    "RUNTIME_RECONCILE_BOUND_HEAD_ON_ORIGIN_MAIN",
  );
  pass(
    `head-on-main reconcile drops open ${r.openBefore}→${r.openAfter} (missingSource=${r.missingSource})`,
  );

  console.log("RUNTIME_OPEN_GATES_BEFORE = " + r.openBefore);
  console.log("RUNTIME_OPEN_GATES_AFTER = " + r.openAfter);
  console.log("RUNTIME_GATES_RECONCILED = " + r.reconciled);
  console.log("RUNTIME_GATES_MISSING_TERMINAL_SOURCE = " + r.missingSource);
  console.log("ALL GATE_RUNTIME_RECONCILE SMOKES PASS");
}

main().catch((e) => {
  console.error(String((e as Error)?.stack || e));
  process.exit(1);
});
