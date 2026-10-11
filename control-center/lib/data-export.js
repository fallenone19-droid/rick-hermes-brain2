/**
 * Stage D/E read-only data export — authenticated routes only; no secrets.
 */
import { listIncomeSources, listManualIncomeEntries, aggregateIncome } from "./income-providers.js";
import { listMoneyGoals } from "./money-goals.js";
import { listManagedTasks } from "./task-mgmt.js";
import { listProjectAnalytics } from "./project-analytics.js";
import { listActivity } from "./activity.js";
import { redactLedgerText } from "./money-ledger.js";
import { buildProviderCapabilityMatrix } from "./provider-capability-matrix.js";
import {
  buildExecutiveReport,
  buildGoalPerformanceReport,
  buildProjectPerformanceReport,
  getReconciliationDetails,
} from "./reporting-engine.js";

export const DATA_EXPORT_AVAILABLE = true;
export const DATA_EXPORT_CONTAINS_RAW_SECRETS = false;

const KINDS = new Set([
  "income_summary",
  "manual_income",
  "goals",
  "tasks",
  "project_metrics",
  "activity",
  "provider_matrix",
  "executive_report",
  "goal_report",
  "project_report",
  "reconciliation",
]);

function stripSecrets(obj) {
  const s = JSON.stringify(obj);
  // Refuse only value-like secret material — secret NAMES (e.g. YOUTUBE_ACCESS_TOKEN) are OK
  if (
    /GOOGLE_CLIENT_SECRET\s*[:=]\s*\S+/i.test(s) ||
    /Bearer\s+[A-Za-z0-9._-]{12,}/i.test(s) ||
    /sk-[A-Za-z0-9]{10,}/i.test(s) ||
    /"password"\s*:\s*"[^"]{4,}"/i.test(s)
  ) {
    throw new Error("export refused: potential secret material");
  }
  return obj;
}

export function buildExportPayload(kind, opts = {}) {
  if (!KINDS.has(kind)) throw new Error("unsupported export kind");
  let data;
  if (kind === "income_summary") {
    const sources = listIncomeSources();
    data = {
      kind,
      generatedAt: new Date().toISOString(),
      aggregate: aggregateIncome(sources),
      sources: sources.map((s) => ({
        sourceId: s.sourceId,
        sourceName: s.sourceName,
        connectionStatus: s.connectionStatus,
        actualSettled: s.actualSettled ?? null,
        pending: s.pending ?? null,
        estimated: s.estimated ?? null,
        currency: s.currency || "USD",
      })),
    };
  } else if (kind === "manual_income") {
    data = {
      kind,
      generatedAt: new Date().toISOString(),
      entries: listManualIncomeEntries(500).map((e) => ({
        entryId: e.entry_id,
        sourceLabel: redactLedgerText(e.source_label),
        amount: e.amount,
        currency: e.currency,
        entryDate: e.entry_date,
        revenueKind: e.revenue_kind,
        notes: redactLedgerText(e.notes),
      })),
    };
  } else if (kind === "goals") {
    data = { kind, generatedAt: new Date().toISOString(), goals: listMoneyGoals() };
  } else if (kind === "tasks") {
    data = {
      kind,
      generatedAt: new Date().toISOString(),
      tasks: listManagedTasks({}).map((t) => ({
        id: t.id,
        title: t.title,
        priority: t.priority,
        workflowState: t.workflowState,
        authorityClass: t.authorityClass,
        projectId: t.projectId,
        createdAt: t.createdAt,
        updatedAt: t.updatedAt,
      })),
    };
  } else if (kind === "project_metrics") {
    data = {
      kind,
      generatedAt: new Date().toISOString(),
      projects: listProjectAnalytics("30D"),
    };
  } else if (kind === "activity") {
    data = {
      kind,
      generatedAt: new Date().toISOString(),
      events: listActivity({ limit: 200 }),
    };
  } else if (kind === "executive_report") {
    data = {
      kind,
      generatedAt: new Date().toISOString(),
      report: buildExecutiveReport(opts.period || "THIS_MONTH"),
    };
  } else if (kind === "goal_report") {
    data = {
      kind,
      generatedAt: new Date().toISOString(),
      report: buildGoalPerformanceReport(opts.goalId),
    };
  } else if (kind === "project_report") {
    data = {
      kind,
      generatedAt: new Date().toISOString(),
      report: buildProjectPerformanceReport(
        opts.projectKey || opts.project || "",
        opts.period || "THIS_MONTH",
      ),
    };
  } else if (kind === "reconciliation") {
    data = {
      kind,
      generatedAt: new Date().toISOString(),
      rows: getReconciliationDetails(),
    };
  } else {
    data = {
      kind,
      generatedAt: new Date().toISOString(),
      matrix: buildProviderCapabilityMatrix().map((r) => ({
        ...r,
        // never include secret values — names only already
      })),
    };
  }
  return stripSecrets(data);
}

export function toCsv(rows, columns) {
  const esc = (v) => {
    const s = v == null ? "" : String(v);
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const header = columns.join(",");
  const lines = rows.map((r) => columns.map((c) => esc(r[c])).join(","));
  return [header, ...lines].join("\n");
}

export function exportAs(kind, format = "json", opts = {}) {
  const payload = buildExportPayload(kind, opts);
  if (format === "json") {
    return {
      contentType: "application/json; charset=utf-8",
      body: JSON.stringify(payload, null, 2),
      filename: `cc-${kind}.json`,
    };
  }
  if (format !== "csv") throw new Error("format must be json or csv");
  let rows = [];
  let columns = [];
  if (kind === "manual_income") {
    rows = payload.entries;
    columns = ["entryId", "sourceLabel", "amount", "currency", "entryDate", "revenueKind", "notes"];
  } else if (kind === "goals") {
    rows = payload.goals;
    columns = ["goalId", "goalName", "targetAmount", "currency", "status", "deadline", "scope"];
  } else if (kind === "tasks") {
    rows = payload.tasks;
    columns = ["id", "title", "priority", "workflowState", "authorityClass", "projectId", "updatedAt"];
  } else if (kind === "activity") {
    rows = payload.events.map((e) => ({
      eventId: e.event_id || e.eventId,
      kind: e.kind,
      summary: e.summary,
      status: e.status,
      createdAt: e.created_at || e.createdAt,
      projectId: e.project_id || e.projectId,
      taskId: e.task_id || e.taskId,
    }));
    columns = ["eventId", "kind", "summary", "status", "createdAt", "projectId", "taskId"];
  } else if (kind === "reconciliation") {
    rows = (payload.rows || []).map((r) => ({
      source: r.source,
      period: r.period,
      amount: r.amount,
      dataClass: r.dataClass,
      fetchedAt: r.fetchedAt,
      isCurrent: r.isCurrent,
      wasManual: r.wasManual,
      revised: r.revised,
    }));
    columns = [
      "source",
      "period",
      "amount",
      "dataClass",
      "fetchedAt",
      "isCurrent",
      "wasManual",
      "revised",
    ];
  } else {
    // flatten summary objects to single-row csv
    rows = [{ payload: JSON.stringify(payload) }];
    columns = ["payload"];
  }
  return {
    contentType: "text/csv; charset=utf-8",
    body: toCsv(rows, columns),
    filename: `cc-${kind}.csv`,
  };
}
