/**
 * Stage E report snapshots — historical evidence only.
 * Must never override live canonical data.
 */
import { getDbInternal, getSchemaVersion } from "./db.js";
import { newId } from "./security.js";
import { recordActivity } from "./activity.js";
import {
  buildExecutiveReport,
  buildProjectPerformanceReport,
  buildGoalPerformanceReport,
  buildProjectComparison,
  REPORT_SNAPSHOT_OVERRIDES_LIVE_CANON,
} from "./reporting-engine.js";

export { REPORT_SNAPSHOT_OVERRIDES_LIVE_CANON };

function ensure() {
  if (getSchemaVersion() < 7) throw new Error("STAGE_E_SCHEMA_REQUIRED");
  if (REPORT_SNAPSHOT_OVERRIDES_LIVE_CANON) {
    throw new Error("REPORT_SNAPSHOT_OVERRIDES_LIVE_CANON must be NO");
  }
}

/**
 * @param {'EXECUTIVE'|'PROJECT'|'GOAL'|'COMPARISON'} reportType
 * @param {object} opts
 */
export function createReportSnapshot(reportType, opts = {}) {
  ensure();
  const period = opts.period || "THIS_MONTH";
  let result;
  let reportId;
  if (reportType === "EXECUTIVE") {
    result = buildExecutiveReport(period, opts.custom);
    reportId = `exec_${period}`;
  } else if (reportType === "PROJECT") {
    result = buildProjectPerformanceReport(opts.projectKey, period);
    reportId = `proj_${opts.projectKey}_${period}`;
  } else if (reportType === "GOAL") {
    result = buildGoalPerformanceReport(opts.goalId);
    reportId = `goal_${opts.goalId || "all"}`;
  } else if (reportType === "COMPARISON") {
    result = buildProjectComparison(period);
    reportId = `cmp_${period}`;
  } else {
    throw new Error("unsupported report type");
  }

  const snapshotId = newId("rsnap");
  const now = new Date().toISOString();
  const sourceSummary = {
    reportType,
    period,
    dataAsOf: now,
    overridesLiveCanon: false,
  };
  getDbInternal()
    .prepare(
      `INSERT INTO report_snapshots
       (snapshot_id, report_id, report_type, period, created_at, data_as_of, source_summary_json, result_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      snapshotId,
      reportId,
      reportType,
      period,
      now,
      now,
      JSON.stringify(sourceSummary),
      JSON.stringify(result),
    );
  recordActivity({
    kind: "report_snapshot_created",
    summary: `Report snapshot: ${reportType} ${period}`,
    detail: { snapshotId, reportId, reportType },
  });
  return getReportSnapshot(snapshotId);
}

export function getReportSnapshot(snapshotId) {
  ensure();
  const r = getDbInternal()
    .prepare("SELECT * FROM report_snapshots WHERE snapshot_id = ?")
    .get(snapshotId);
  return rowToSnap(r);
}

export function listReportSnapshots(reportType, limit = 20) {
  ensure();
  const rows = reportType
    ? getDbInternal()
        .prepare(
          "SELECT * FROM report_snapshots WHERE report_type = ? ORDER BY created_at DESC LIMIT ?",
        )
        .all(reportType, limit)
    : getDbInternal()
        .prepare("SELECT * FROM report_snapshots ORDER BY created_at DESC LIMIT ?")
        .all(limit);
  return rows.map(rowToSnap);
}

function rowToSnap(r) {
  if (!r) return null;
  let sourceSummary = null;
  let result = null;
  try {
    sourceSummary = r.source_summary_json ? JSON.parse(r.source_summary_json) : null;
  } catch {
    sourceSummary = null;
  }
  try {
    result = r.result_json ? JSON.parse(r.result_json) : null;
  } catch {
    result = null;
  }
  return {
    snapshotId: r.snapshot_id,
    REPORT_ID: r.report_id,
    REPORT_TYPE: r.report_type,
    PERIOD: r.period,
    CREATED_AT: r.created_at,
    DATA_AS_OF: r.data_as_of,
    SOURCE_SUMMARY: sourceSummary,
    RESULT: result,
    overridesLiveCanon: false,
  };
}
