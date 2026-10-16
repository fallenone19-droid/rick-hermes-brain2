import fs from "node:fs";
import path from "node:path";
import { loadToolkitConfig } from "./registry";

export type TraceEvent = {
  /** Job or task id the event belongs to. */
  jobId: string;
  /** Short event name, e.g. "started", "tool_call", "finished". */
  event: string;
  detail?: Record<string, string | number | boolean | null>;
};
export type TraceRecord = TraceEvent & { ts: string };

const SECRET_RE = /\b(sk-[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{20,}|xox[abp]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16})\b|((api[_-]?key|token|secret|password|authorization)\s*[:=]\s*)\S+/gi;

export function redact(s: string): string {
  return s.replace(SECRET_RE, (m, _a, prefix) => (prefix ? `${prefix}[redacted]` : "[redacted]"));
}

export function traceDir(hermesHome: string): string {
  return path.join(hermesHome, "rick-toolkit", "trace");
}

/** rick-trace: append one redacted event to today's JSONL file. The engine behind it is chosen in toolkit.config.json. */
export function trace(ev: TraceEvent, opts: { hermesHome: string; repoRoot?: string; now?: Date }): TraceRecord {
  const cap = loadToolkitConfig(opts.repoRoot).capabilities["rick-trace"];
  if (!cap) throw new Error("rick_trace_not_configured");
  const engine = cap.engines[cap.engine];
  if (engine?.blocked) throw new Error(`rick_trace_license_blocked:${cap.engine}`);
  if (engine?.unavailable) throw new Error(`rick_trace_engine_unavailable:${cap.engine}`);
  if (cap.engine !== "jsonl") throw new Error(`rick_trace_engine_not_wired:${cap.engine}`);
  if (!ev.jobId?.trim() || !ev.event?.trim()) throw new Error("rick_trace_bad_event");
  const now = opts.now ?? new Date();
  const detail = ev.detail
    ? Object.fromEntries(Object.entries(ev.detail).map(([k, v]) => [k, typeof v === "string" ? redact(v) : v]))
    : undefined;
  const rec: TraceRecord = { ts: now.toISOString(), jobId: redact(ev.jobId), event: redact(ev.event), ...(detail ? { detail } : {}) };
  const dir = traceDir(opts.hermesHome);
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, `${rec.ts.slice(0, 10)}.jsonl`), `${JSON.stringify(rec)}\n`, "utf8");
  return rec;
}

export function readTrace(hermesHome: string, day: string): TraceRecord[] {
  const file = path.join(traceDir(hermesHome), `${day}.jsonl`);
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as TraceRecord);
}
