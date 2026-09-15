import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { SELF_CODING_ENGINE_VERSION, type DevelopmentMemory, type EngineStep, type EngineStopReason } from "./types";

export const MEMORY_RELATIVE = path.join(
  ".hermes",
  "development",
  "self-coding",
  "MEMORY.json",
);

export function memoryPath(root: string): string {
  return path.join(root, MEMORY_RELATIVE);
}

export function emptyMemory(now = new Date().toISOString()): DevelopmentMemory {
  return {
    schemaVersion: 1,
    engineVersion: SELF_CODING_ENGINE_VERSION,
    updatedAt: now,
    lastTaskId: null,
    lastStageId: null,
    resumePoint: "INIT",
    lastStopReason: null,
    entries: [],
  };
}

export function loadMemory(root: string): DevelopmentMemory {
  const file = memoryPath(root);
  if (!existsSync(file)) return emptyMemory();
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as DevelopmentMemory;
    if (!parsed || parsed.schemaVersion !== 1) return emptyMemory();
    return {
      ...emptyMemory(),
      ...parsed,
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
    };
  } catch {
    return emptyMemory();
  }
}

export function saveMemory(root: string, memory: DevelopmentMemory): void {
  const file = memoryPath(root);
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(memory, null, 2)}\n`, "utf8");
  renameSync(tmp, file);
}

export function appendMemory(opts: {
  root: string;
  taskId: string;
  stageId: string;
  step: EngineStep;
  detail: string;
  stopReason?: EngineStopReason | null;
}): DevelopmentMemory {
  const now = new Date().toISOString();
  const memory = loadMemory(opts.root);
  memory.updatedAt = now;
  memory.lastTaskId = opts.taskId;
  memory.lastStageId = opts.stageId;
  memory.resumePoint = opts.step;
  if (opts.stopReason) memory.lastStopReason = opts.stopReason;
  memory.entries.push({
    at: now,
    taskId: opts.taskId,
    stageId: opts.stageId,
    step: opts.step,
    detail: opts.detail,
  });
  if (memory.entries.length > 200) {
    memory.entries = memory.entries.slice(-200);
  }
  saveMemory(opts.root, memory);
  return memory;
}
