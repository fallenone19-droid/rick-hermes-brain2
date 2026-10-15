import { workerProtectedPrompt } from "../rick-loop-doctor/decide";
import { loadLessons, workerLessonsPrompt } from "../rick-lessons/lessons";
import { WORKER_PR_FILES_RULE } from "../rick-development-supervisor/files-in-pr";
import { WORKER_EXTERNAL_CONTENT_POLICY } from "../rick-security/worker-external-content-policy";
import { WORKER_LEAST_PRIVILEGE_POLICY } from "../rick-security/worker-least-privilege-policy";

export type WorkerLaunchTask = {
  title: string;
  roadmap_item: string;
  task_id: string;
};

function lessonsSection(): string {
  const lessons = loadLessons();
  const block = workerLessonsPrompt(lessons);
  return block ? `\n\n${block}` : "";
}

/** Default Cursor / Claude worker launch text (scheduler + tests). */
export function buildWorkerLaunchPrompt(task: WorkerLaunchTask): string {
  return `[Rick worker job] ${WORKER_EXTERNAL_CONTENT_POLICY}\n${WORKER_LEAST_PRIVILEGE_POLICY}\n${task.title}\nroadmap_item=${task.roadmap_item}\ntask_id=${task.task_id}\n${workerProtectedPrompt()}\n\n${WORKER_PR_FILES_RULE}${lessonsSection()}`;
}
