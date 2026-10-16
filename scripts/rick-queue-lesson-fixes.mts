/** Queue a code-fix task for every lesson repeated 5+ times (the doctor does this each pass; this is the same rule on demand). */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { lessonFixTasks } from "../src/lib/rick-lessons/repeat-rule";
import { loadLessons } from "../src/lib/rick-lessons/lessons";
import { createRoadmapTask, loadTaskLedger } from "../src/lib/rick-worker-orchestrator/task-state";

const hermes = process.env.HERMES_HOME || "/mnt/c/Users/falle/AppData/Local/hermes";
const file = path.join(hermes, "rick-loop-doctor", "lessons-hits.json");
const hits = existsSync(file) ? JSON.parse(readFileSync(file, "utf8").replace(/^﻿/, "")).hits || {} : {};
const ledger = await loadTaskLedger();
const existingKeys = new Set(ledger.tasks.map((t) => String(t.idempotency_key || "")).filter(Boolean));
const onlyArg = process.argv.indexOf("--only");
const only = onlyArg >= 0 ? new Set(String(process.argv[onlyArg + 1] || "").split(",")) : null;
const tasks = lessonFixTasks({ lessons: loadLessons(), hits, existingKeys }).filter((t) => !only || only.has(t.lessonId));
for (const t of tasks) {
  if (process.argv.includes("--write")) await createRoadmapTask({ roadmap_item: t.roadmap_item, title: t.title, priority: 60, idempotency_key: t.idempotency_key, added_by: "report-card" });
  console.log(`${process.argv.includes("--write") ? "Queued" : "Would queue"} ${t.roadmap_item} (${t.repeats} repeats)`);
}
if (!tasks.length) console.log("Nothing to queue.");
