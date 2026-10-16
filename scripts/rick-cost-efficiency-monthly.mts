#!/usr/bin/env npx tsx
/**
 * Monthly "where can we save" report (concrete proposals, no invented totals).
 * roadmap_item=michael-rick-cost-efficiency-1bed47
 *
 * Usage:
 *   npx tsx scripts/rick-cost-efficiency-monthly.mts
 *   npx tsx scripts/rick-cost-efficiency-monthly.mts --month 2026-10
 */
import { ROADMAP_ITEM } from "../src/lib/rick-cost-efficiency/contracts.ts";
import { syncLedgerFromRealRecords } from "../src/lib/rick-cost-efficiency/from-records.ts";
import { resolveWorkerJobsDir } from "../src/lib/rick-worker-orchestrator/hermes-fac-paths.ts";
import {
  buildMonthlyReport,
  writeMonthlyReport,
} from "../src/lib/rick-cost-efficiency/monthly-report.ts";

function argOne(name: string): string | null {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) return null;
  return process.argv[i + 1];
}

function main() {
  const hermes = process.env.HERMES_HOME?.trim() || "";
  if (!hermes) {
    console.error("FAIL: set HERMES_HOME to a writable folder");
    process.exit(1);
  }
  const month =
    argOne("--month") || new Date().toISOString().slice(0, 7);
  // Fill the ledger from the real worker job records and inspections first, so the report is never built from an empty ledger.
  try {
    console.log(`sync=${JSON.stringify(syncLedgerFromRealRecords({ hermesHome: hermes, jobsDir: resolveWorkerJobsDir() }))}`);
  } catch (e) {
    console.log(`sync=SKIPPED (${e instanceof Error ? e.message : String(e)})`);
  }
  const report = buildMonthlyReport({ hermesHome: hermes, month });
  const out = writeMonthlyReport(hermes, report);

  console.log(`roadmap_item=${ROADMAP_ITEM}`);
  console.log(`month=${report.month}`);
  console.log(`lines_read=${report.linesRead}`);
  console.log(`products_tracked=${report.productsTracked}`);
  console.log(`report_path=${out}`);
  for (const p of report.proposals) {
    console.log(`proposal[${p.priority}]=${p.title}`);
  }
  console.log(report.note);
  console.log("OK: monthly cost-efficiency report written");
}

main();
