/**
 * Overnight batch: keep launching while approvals wait.
 * One running worker. Up to three waiting gates. Disjoint files only.
 * Nothing here merges. Michael's Approve is still required.
 */
import { execFileSync } from "../external-call";

export const OVERNIGHT_WAITING_GATE_CAP = 3;

export const ROADMAP_TOUCH_PATHS: Record<string, readonly string[]> = {
  "cc-nav-coming-soon": ["control-center/lib/nav.js", "control-center/public/nav"],
  "cc-roadmap-view": ["control-center/lib/roadmap-view.js"],
  "cc-bak-cleanup": [
    "scripts/rick-bak-cleanup.ps1",
    "scripts/rick-bak-cleanup.mjs",
  ],
  "cc-poll-status-log-tail": ["control-center/lib/poll-status.js"],
  "cc-health-fix-button": [
    "control-center/lib/health-fix.js",
    "control-center/lib/health-ops-status.js",
    "control-center/lib/poll-status.js",
    "control-center/server.js",
    "scripts/rick-health-fix-workers.ps1",
  ],
  "worker-status": [
    "control-center/lib/worker-status.js",
    "control-center/lib/modern-home.js",
    "control-center/lib/rick-chat.js",
    "control-center/server.js",
  ],
  "ntfy-phone": [
    "scripts/ntfy-push.mjs",
    "scripts/rick-ntfy-watch.mjs",
    "scripts/set-ntfy.ps1",
  ],
  "app-in-app-alerts": [
    "scripts/rick-app-alerts.mjs",
    "scripts/rick-ntfy-watch.mjs",
    "scripts/ntfy-push.mjs",
    "scripts/rick-sentinel.ps1",
    "scripts/set-ntfy.ps1",
    "control-center/lib/app-api.js",
    "control-center/lib/app-alerts.js",
    "android/rick/app/src/main/java/com/michaelhall/rick",
  ],
  "app-update-check-proof": [
    "scripts/rick-app-update-check-smoke.mjs",
    "control-center/lib/app-api.js",
    "control-center/test/app-api.test.js",
    "android/rick/app/src/main/java/com/michaelhall/rick",
  ],
  "rick-healthchecks-deadman": [
    "scripts/healthchecks-ping.mjs",
    "scripts/set-healthchecks.ps1",
    "scripts/rick-permanent-watchdog.ps1",
  ],
  "rick-permanent-watchdog": [
    "scripts/healthchecks-ping.mjs",
    "scripts/set-healthchecks.ps1",
    "scripts/rick-permanent-watchdog.ps1",
  ],
  "rick-sec-prompt-injection": [
    "src/lib/rick-security",
    "src/lib/rick-discord-human-gate/complete-auto-submit.ts",
  ],
  "rick-sec-secrets": [
    "src/lib/rick-security",
    "src/lib/rick-discord-human-gate/complete-auto-submit.ts",
  ],
  "rick-sec-least-privilege": [
    "src/lib/rick-security",
    "src/lib/rick-workers/tool-scope.ts",
    "src/lib/rick-worker-orchestrator/worker-launch-prompt.ts",
  ],
  "rick-sec-approvals": [
    "src/lib/rick-security",
    "control-center/lib/approval-security-audit.js",
    "control-center/lib/approval-security-integrity.js",
    "control-center/lib/discord-gate-inbox.js",
  ],
  "overnight-batch": [
    "src/lib/rick-worker-orchestrator/overnight.ts",
    "src/lib/rick-worker-orchestrator/land-cursor-loop.ts",
    "scripts/ntfy-push.mjs",
    "scripts/rick-overnight-regate.mts",
  ],
};

export type WaitingGateRow = {
  status?: string;
  gate_type?: string;
  roadmap_item?: string | null;
  pr_number?: number | null;
  bound_base_sha?: string | null;
  bound_head?: string | null;
  branch?: string | null;
  created_at?: string | null;
  gate_id?: string | null;
};

export function countWaitingGates(gates: WaitingGateRow[]): number {
  return gates.filter((gate) => {
    const status = String(gate.status || "");
    return (
      gate.gate_type === "PR_MERGE" &&
      (status === "PENDING" || status === "APPROVED")
    );
  }).length;
}

export function pathsForRoadmapItem(roadmapItem: string | null | undefined): string[] {
  const rows = ROADMAP_TOUCH_PATHS[String(roadmapItem || "")];
  return rows ? [...rows] : [];
}

function normPath(value: string): string {
  return value.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
}

export function pathsOverlap(left: readonly string[], right: readonly string[]): boolean {
  if (!left.length || !right.length) return true;
  for (const rawA of left) {
    const a = normPath(rawA);
    for (const rawB of right) {
      const b = normPath(rawB);
      if (a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`)) return true;
    }
  }
  return false;
}

export type OvernightTask = {
  task_id: string;
  roadmap_item: string;
  state: string;
  priority: number;
  created_at: string;
};

export function selectOvernightTask(opts: {
  tasks: OvernightTask[];
  openRoadmapItems: string[];
  waitingGateCount: number;
}): { task_id: string | null; reason: string } {
  if (opts.waitingGateCount >= OVERNIGHT_WAITING_GATE_CAP) {
    return { task_id: null, reason: "SKIP_WAITING_GATE_CAP" };
  }
  const openPaths = opts.openRoadmapItems.flatMap((item) => pathsForRoadmapItem(item));
  const candidates = opts.tasks
    .filter((task) => task.state === "READY" || task.state === "BLOCKED_DEPENDENCY" || task.state === "FAILED_RETRYABLE")
    .filter((task) => {
      const paths = pathsForRoadmapItem(task.roadmap_item);
      if (!opts.openRoadmapItems.length) return true;
      return !pathsOverlap(paths, openPaths);
    })
    .sort((a, b) => a.priority - b.priority || a.created_at.localeCompare(b.created_at));
  const selected = candidates[0];
  if (!selected) return { task_id: null, reason: "SKIP_FILE_OVERLAP" };
  return { task_id: selected.task_id, reason: "OVERNIGHT_READY" };
}

export function gatesNeedingRebase(gates: WaitingGateRow[], originMain: string): WaitingGateRow[] {
  const main = originMain.trim().toLowerCase();
  return gates
    .filter((gate) => {
      if (gate.gate_type !== "PR_MERGE" || gate.status !== "PENDING") return false;
      const base = String(gate.bound_base_sha || "").trim().toLowerCase();
      return /^[0-9a-f]{40}$/.test(base) && base !== main;
    })
    .sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")));
}

export function rebaseBranchOnto(opts: {
  repoDir: string;
  branch: string;
  onto: string;
}): { ok: true; head: string } | { ok: false; reason: "CONFLICT" | "GIT"; detail: string } {
  const branch = opts.branch.trim();
  if (!branch.startsWith("cursor/")) {
    return { ok: false, reason: "GIT", detail: "BRANCH_NOT_CURSOR" };
  }
  try {
    execFileSync("git", ["rebase", opts.onto, branch], {
      cwd: opts.repoDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    const head = execFileSync("git", ["rev-parse", branch], {
      cwd: opts.repoDir,
      encoding: "utf8",
    }).trim();
    return { ok: true, head };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    try {
      execFileSync("git", ["rebase", "--abort"], { cwd: opts.repoDir, stdio: "ignore" });
    } catch {
      /* no rebase in progress */
    }
    if (/conflict|could not apply/i.test(detail)) {
      return { ok: false, reason: "CONFLICT", detail: detail.slice(0, 300) };
    }
    return { ok: false, reason: "GIT", detail: detail.slice(0, 300) };
  }
}
