import fs from "node:fs/promises";
import path from "node:path";
import type { Task, TaskStatus } from "@/lib/rick-core/types";

const TASKS_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-tasks.json",
);

type TaskStore = { version: 1; tasks: Task[] };

async function load(): Promise<TaskStore> {
  try {
    const raw = await fs.readFile(TASKS_PATH, "utf8");
    const parsed = JSON.parse(raw) as TaskStore;
    return { version: 1, tasks: parsed.tasks ?? [] };
  } catch {
    return { version: 1, tasks: [] };
  }
}

async function save(store: TaskStore): Promise<void> {
  await fs.mkdir(path.dirname(TASKS_PATH), { recursive: true });
  await fs.writeFile(TASKS_PATH, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export async function listTasks(filter?: {
  status?: TaskStatus;
  projectId?: string;
}): Promise<Task[]> {
  const store = await load();
  return store.tasks.filter((t) => {
    if (filter?.status && t.status !== filter.status) return false;
    if (filter?.projectId && t.projectId !== filter.projectId) return false;
    return true;
  });
}

export async function addTask(input: {
  title: string;
  phase?: string;
  projectId?: string;
  notes?: string;
  needsApproval?: boolean;
}): Promise<Task> {
  const store = await load();
  const now = new Date().toISOString();
  const task: Task = {
    id: `task_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    title: input.title.trim(),
    status: "todo",
    phase: input.phase ?? "PHASE 0",
    projectId: input.projectId,
    notes: input.notes,
    needsApproval: input.needsApproval ?? false,
    createdAt: now,
    updatedAt: now,
  };
  store.tasks.push(task);
  await save(store);
  return task;
}

export async function updateTask(
  taskId: string,
  patch: Partial<Pick<Task, "title" | "status" | "notes" | "phase">>,
): Promise<Task | null> {
  const store = await load();
  const task = store.tasks.find((t) => t.id === taskId);
  if (!task) return null;
  Object.assign(task, patch, { updatedAt: new Date().toISOString() });
  await save(store);
  return task;
}

export function tasksContextBlock(tasks: Task[]): string {
  const open = tasks.filter((t) => t.status === "todo" || t.status === "doing");
  if (!open.length) return "## Tasks\n(none open)";
  return [
    "## Tasks",
    ...open.slice(0, 20).map(
      (t) =>
        `- [${t.status}] ${t.id}: ${t.title}${t.needsApproval ? " (needs approval)" : ""}`,
    ),
  ].join("\n");
}
