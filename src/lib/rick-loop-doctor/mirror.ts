/** Scrubbed read-only snapshot of Linux-side Rick state. No secrets. */

const SECRET_ASSIGNMENT =
  /\b(api[_-]?key|token|secret|password|authorization|cookie|session[_-]?secret|topic|bearer)\b\s*[:=]\s*\S+/gi;
const KEY_MATERIAL = /\b(?:sk|pk|rk|ghp|gho|github_pat|xox[baprs])-[A-Za-z0-9_\-]{6,}\b/g;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const BEARER = /Bearer\s+[A-Za-z0-9._\-]+/gi;

export function scrubText(input: string): string {
  return String(input)
    .replace(EMAIL, "[redacted-email]")
    .replace(BEARER, "Bearer [redacted]")
    .replace(KEY_MATERIAL, "[redacted]")
    .replace(SECRET_ASSIGNMENT, "$1=[redacted]");
}

export function scrubValue(value: unknown): unknown {
  if (typeof value === "string") return scrubText(value);
  if (Array.isArray(value)) return value.map((item) => scrubValue(item));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      if (/key|token|secret|password|cookie|authorization|topic|env/i.test(key)) continue;
      out[key] = scrubValue(inner);
    }
    return out;
  }
  return value;
}

export type MirrorJob = {
  worker_job_id: string;
  task_id: string;
  roadmap_item: string;
  state: string;
  started_at: string | null;
  finished_at: string | null;
  worker_agent_id: string | null;
  provider_run_id: string | null;
  attempt: number;
  error: string | null;
  created_at?: string | null;
  adapter?: string | null;
  model?: string | null;
};

export type MirrorTask = {
  task_id: string;
  roadmap_item: string;
  title: string;
  state: string;
  priority: number;
  depends_on: string[];
  blocked_reason: string | null;
  gate_id: string | null;
  last_error: string | null;
};

export type MirrorAgent = {
  job_id: string;
  roadmap_item: string;
  agent_id: string | null;
  run_id: string | null;
  status: string;
  pr_number: number | null;
};

export function doctorLogSince(logText: string, now: Date, windowMs = 24 * 60 * 60 * 1000): string {
  const cutoff = now.getTime() - windowMs;
  const kept = logText.split(/\n/).filter((line) => {
    const stamp = Date.parse(line.slice(0, 24));
    return Number.isFinite(stamp) && stamp >= cutoff;
  });
  return scrubText(kept.join("\n"));
}

export function tailLines(text: string, count = 50): string {
  const lines = text.split(/\n/).filter((line) => line.length > 0);
  return scrubText(lines.slice(-count).join("\n"));
}

export function handoffStage(text: string): { stage: string; roadmap_item: string; pr: string; gate_status: string } {
  const pick = (key: string) => {
    const match = text.match(new RegExp(`^${key}=(.*)$`, "m"));
    return scrubText((match?.[1] || "").trim());
  };
  return {
    stage: pick("CURRENT_STAGE"),
    roadmap_item: pick("ROADMAP_ITEM"),
    pr: pick("PR"),
    gate_status: pick("GATE_STATUS"),
  };
}

export function buildSnapshot(opts: {
  writtenAt: string;
  originMain: string;
  handoffText: string;
  controller: { phase?: string; active_stage?: string | null; active_pr?: string | number | null; updated_at?: string };
  jobs: MirrorJob[];
  tasks: MirrorTask[];
  agents: MirrorAgent[];
  doctorLogTail: string;
}): string {
  return JSON.stringify(scrubValue({
    written_at: opts.writtenAt,
    origin_main: opts.originMain,
    handoff: handoffStage(opts.handoffText),
    controller: opts.controller,
    jobs: opts.jobs,
    tasks: opts.tasks,
    agents: opts.agents,
    doctor_log_tail: tailLines(opts.doctorLogTail, 40),
  }), null, 2);
}
