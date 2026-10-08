#!/usr/bin/env npx tsx
/**
 * Clear WAITING_MERGE rows bound to STALE/missing/DENIED/CONSUMED gates.
 * Safe to run on Windows/WSL against Hermes waiting ledger.
 * Does NOT merge. Does NOT widen authority.
 *
 * Usage:
 *   RICK_WAITING_TASKS_PATH=... RICK_DISCORD_HUMAN_GATE_DIR=... \
 *     npx tsx scripts/rick-clear-orphan-waiting-merge.ts
 *
 * Optional: --gate-id dhg_9ec9ece6c3ae4450 (only clear that gate's WAITING_MERGE)
 */
import {
  clearOrphanWaitingMergeRows,
  clearWaitingTask,
  loadHumanGate,
  loadWaitingLedger,
  listByKind,
} from "../src/lib/rick-discord-human-gate";

async function main(): Promise<void> {
  const i = process.argv.indexOf("--gate-id");
  const only =
    i >= 0 && process.argv[i + 1] ? String(process.argv[i + 1]).trim() : null;

  if (only) {
    const ledger = await loadWaitingLedger();
    const rows = listByKind(ledger, "WAITING_MERGE").filter(
      (r) => r.gate_id === only,
    );
    const cleared: string[] = [];
    for (const row of rows) {
      if (!row.task_id) continue;
      const gate = await loadHumanGate(only);
      if (!gate || gate.status !== "APPROVED" || gate.consumed_at) {
        await clearWaitingTask(row.task_id);
        cleared.push(row.task_id);
      }
    }
    console.log(
      JSON.stringify(
        {
          ok: true,
          gate_id: only,
          cleared_waiting_merge: cleared,
        },
        null,
        2,
      ),
    );
    return;
  }

  const cleared = await clearOrphanWaitingMergeRows();
  console.log(
    JSON.stringify({ ok: true, cleared_waiting_merge: cleared }, null, 2),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
