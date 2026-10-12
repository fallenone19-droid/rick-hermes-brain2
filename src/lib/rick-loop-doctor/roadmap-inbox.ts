/**
 * Michael's roadmap inbox → ledger tasks. Pure planning plus one driver with injected ledger and inbox I/O,
 * so the doctor and its tests share the same code.
 *
 * Rules: a new entry becomes a READY task at the position Michael asked for (no extra approval; normal gates
 * still apply when it lands). The entry is marked picked_up (never deleted). Picking up twice is impossible:
 * entries already marked are skipped, and the task is created under the idempotency key `inbox:<id>`.
 * A bad entry is marked rejected with a reason and never crashes the pass.
 */

export type InboxEntry = {
  id?: string;
  title?: string;
  description?: string;
  position?: { mode?: string; after_item?: string } | null;
  added_by?: string;
  added_at?: string;
  status?: string;
  picked_up_at?: string | null;
  task_id?: string | null;
  rejected_at?: string | null;
  rejected_reason?: string | null;
};

export type InboxTask = {
  task_id: string;
  roadmap_item: string;
  title: string;
  state: string;
  priority: number;
  idempotency_key?: string | null;
  depends_on?: string[];
};

export type InboxPatch = Partial<InboxEntry>;

const TITLE_MAX = 200;
const DESC_MAX = 2000;
const SECRET = /API_KEY|TOKEN|SECRET|PASSWORD|sk-|Bearer |BEGIN (?:RSA |OPENSSH )?PRIVATE/i;
const WAITING = new Set(["ESCALATED", "PARKED_AWAITING_HUMAN"]);
const RUNNING = new Set(["RUNNING", "APPROVED_PENDING_RESUME"]);

export function isNewEntry(e: InboxEntry): boolean {
  return !e.picked_up_at && !e.rejected_at && e.status !== "picked_up" && e.status !== "rejected";
}

/** Reason the entry cannot be taken, or null when it is fine. */
export function entryProblem(e: InboxEntry): string | null {
  if (!e || typeof e !== "object") return "Entry is not an object.";
  if (!e.id || typeof e.id !== "string") return "Entry has no id.";
  const title = String(e.title ?? "").trim();
  if (!title) return "Entry has no title.";
  if (title.length > TITLE_MAX) return "Title is too long.";
  if (String(e.description ?? "").length > DESC_MAX) return "Description is too long.";
  if (SECRET.test(title) || SECRET.test(String(e.description ?? ""))) return "Text looks like a secret.";
  if (e.added_by !== "michael") return "Entry was not added by michael.";
  const mode = e.position?.mode ?? "bottom";
  if (!["top", "after", "bottom"].includes(mode)) return `Unknown position "${mode}".`;
  if (mode === "after" && !String(e.position?.after_item ?? "").trim()) return "Position is After but no item was named.";
  return null;
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;
const open = (tasks: InboxTask[]) => tasks.filter((t) => t.state !== "DONE");

/** Priority that puts the new task where Michael asked. Lower runs first. */
export function planPriority(entry: InboxEntry, tasks: InboxTask[]): { ok: true; priority: number } | { ok: false; reason: string } {
  const live = open(tasks);
  const prios = live.map((t) => Number(t.priority)).filter((n) => Number.isFinite(n) && n > 0);
  const mode = entry.position?.mode ?? "bottom";
  if (mode === "top") {
    const min = prios.length ? Math.min(...prios) : 2;
    return { ok: true, priority: round(min > 1 ? min - 1 : min / 2) };
  }
  if (mode === "bottom") {
    const max = prios.length ? Math.max(...prios) : 100;
    return { ok: true, priority: round(max + 1) };
  }
  const key = String(entry.position?.after_item ?? "").trim();
  const anchor = live.find((t) => t.roadmap_item === key || t.task_id === key || t.title === key);
  if (!anchor) {
    return { ok: false, reason: tasks.some((t) => t.roadmap_item === key || t.task_id === key) ? `"${key}" is already done.` : `"${key}" is not on the roadmap.` };
  }
  const px = Number(anchor.priority);
  const above = prios.filter((n) => n > px);
  const next = above.length ? Math.min(...above) : null;
  const priority = round(next == null ? px + 1 : (px + next) / 2);
  if (priority <= px || (next != null && priority >= next)) return { ok: false, reason: `No room after "${key}".` };
  return { ok: true, priority };
}

export function itemSlug(entry: InboxEntry): string {
  const slug = String(entry.title ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return `michael-${slug || "item"}-${String(entry.id ?? "").replace(/^ri_/, "").slice(0, 6)}`;
}

/** Position in the numbered Roadmap list: Running, Waiting on Michael, Next (priority order), Blocked. */
export function listPosition(tasks: InboxTask[], taskId: string): number | null {
  const group = (t: InboxTask) => (RUNNING.has(t.state) ? 0 : WAITING.has(t.state) || t.state.startsWith("WAITING") ? 1 : t.state === "READY" || t.state === "FAILED_RETRYABLE" ? 2 : t.state === "BLOCKED_DEPENDENCY" ? 3 : 4);
  const ordered = open(tasks)
    .map((t, i) => ({ t, i }))
    .sort((a, b) => group(a.t) - group(b.t) || (Number(a.t.priority) || 999) - (Number(b.t.priority) || 999) || a.i - b.i)
    .map((x) => x.t);
  const idx = ordered.findIndex((t) => t.task_id === taskId);
  return idx < 0 ? null : idx + 1;
}

export type InboxDeps = {
  entries: InboxEntry[];
  loadTasks: () => Promise<InboxTask[]>;
  createTask: (opts: {
    roadmap_item: string;
    title: string;
    priority: number;
    idempotency_key: string;
    added_by: string;
    added_at: string;
    inbox_id: string;
  }) => Promise<InboxTask>;
  now: Date;
};

export type InboxResult = {
  patches: Record<string, InboxPatch>;
  lines: string[];
  pickedUp: number;
  rejected: number;
};

export async function pickUpInbox(deps: InboxDeps): Promise<InboxResult> {
  const out: InboxResult = { patches: {}, lines: [], pickedUp: 0, rejected: 0 };
  const stamp = deps.now.toISOString();
  const queue = deps.entries
    .filter((e) => e && typeof e === "object" && isNewEntry(e))
    .sort((a, b) => String(a.added_at ?? "").localeCompare(String(b.added_at ?? "")));
  for (const entry of queue) {
    const id = String(entry.id ?? "");
    try {
      const problem = entryProblem(entry);
      if (problem) {
        if (id) out.patches[id] = { status: "rejected", rejected_at: stamp, rejected_reason: problem };
        out.rejected += 1;
        out.lines.push(`Rejected Michael's roadmap item "${String(entry.title ?? "").slice(0, 60)}": ${problem}`);
        continue;
      }
      const tasks = await deps.loadTasks();
      const key = `inbox:${id}`;
      let task = tasks.find((t) => t.idempotency_key === key) || null;
      if (!task) {
        const plan = planPriority(entry, tasks);
        if (!plan.ok) {
          out.patches[id] = { status: "rejected", rejected_at: stamp, rejected_reason: plan.reason };
          out.rejected += 1;
          out.lines.push(`Rejected Michael's roadmap item "${String(entry.title).slice(0, 60)}": ${plan.reason}`);
          continue;
        }
        const title = String(entry.title).trim().replace(/\s+/g, " ");
        const desc = String(entry.description ?? "").trim().replace(/\s+/g, " ");
        task = await deps.createTask({
          roadmap_item: itemSlug(entry),
          title: desc ? `${title}. ${desc}` : title,
          priority: plan.priority,
          idempotency_key: key,
          added_by: "michael",
          added_at: String(entry.added_at || stamp),
          inbox_id: id,
        });
      }
      const position = listPosition(await deps.loadTasks(), task.task_id);
      out.patches[id] = { status: "picked_up", picked_up_at: stamp, task_id: task.task_id };
      out.pickedUp += 1;
      out.lines.push(`Picked up Michael's roadmap item: ${String(entry.title).trim().slice(0, 80)} → #${position ?? "?"}`);
    } catch (error) {
      // Leave the entry as it is; the next pass tries again. One bad entry never stops the pass.
      const message = error instanceof Error ? error.message : String(error);
      out.lines.push(`Could not take Michael's roadmap item ${id || "(no id)"} yet: ${message.slice(0, 120)}`);
    }
  }
  return out;
}

/** The newest approval or land time on any gate, if it is newer than the recorded progress. */
export function progressFromGates(gates: Array<Record<string, unknown>>, lastProgressAt: string | null): string | null {
  let best = Date.parse(lastProgressAt || "");
  let bestIso: string | null = lastProgressAt;
  for (const g of gates) {
    for (const key of ["approved_at", "consumed_at"]) {
      const iso = g[key];
      const t = typeof iso === "string" ? Date.parse(iso) : NaN;
      if (Number.isFinite(t) && (!Number.isFinite(best) || t > best)) {
        best = t;
        bestIso = iso as string;
      }
    }
  }
  return bestIso;
}
