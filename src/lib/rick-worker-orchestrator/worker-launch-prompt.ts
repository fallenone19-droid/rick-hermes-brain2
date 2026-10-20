import { loadPackIndex, packForTask, packPromptSection, readPack, readPackConfig } from "../rick-skill-packs/packs";
import { recentMemoryLines } from "../rick-skill-packs/memory";
import { rulesLines } from "../rick-skill-packs/rules";
import { rickRepoRoot } from "../rick-repo-root";
import { resolveHermesHome } from "./hermes-fac-paths";
import { workerProtectedPrompt } from "../rick-loop-doctor/decide";
import { loadLessons, workerLessonsPrompt } from "../rick-lessons/lessons";
import { loadFeedbackSection } from "../rick-report-card/feed";
import { WORKER_PR_FILES_RULE } from "../rick-development-supervisor/files-in-pr";
import { workerLoopFreezeRule } from "./loop-freeze-rule";
import { readLadder } from "../rick-loop-doctor/trust-ladder";
import { WORKER_SHARED_FILES_RULE } from "./shared-files-rule";
import { WORKER_SKILLS_SOURCE_RULE } from "./skills-source-rule";
import { WORKER_HYBRID_COMPUTE_RULE, WORKER_LICENSE_RULE, WORKER_QUALITY_RULE } from "./standing-rules";
import { WORKER_EXTERNAL_CONTENT_POLICY } from "../rick-security/worker-external-content-policy";
import { WORKER_LEAST_PRIVILEGE_POLICY } from "../rick-security/worker-least-privilege-policy";
import { WORKER_MCP_FIRST_POLICY } from "../rick-security/worker-mcp-first-policy";
import { WORKER_COST_CONTROL_POLICY } from "../rick-security/worker-cost-control-policy";
import { WORKER_COST_EFFICIENCY_POLICY } from "../rick-security/worker-cost-efficiency-policy";
import { WORKER_SECRETS_POLICY } from "../rick-security/worker-secrets-policy";
import { WORKER_RESEARCH_MARKETING_EXCELLENCE_POLICY } from "../rick-security/worker-research-marketing-excellence-policy";
import { WORKER_APPROVALS_POLICY } from "../rick-security/worker-approvals-policy";

export type WorkerLaunchTask = {
  title: string;
  roadmap_item: string;
  task_id: string;
};

/** The loop-files rule for every worker task; empty only for a loop- task while the trust ladder is at Level 2 or higher (an unreadable ladder counts as Level 0). */
function loopFreezeSection(roadmapItem: string): string {
  let level = 0;
  try {
    const home = resolveHermesHome() || process.env.HERMES_HOME || "";
    if (home) level = readLadder(home).level;
  } catch {
    level = 0;
  }
  const text = workerLoopFreezeRule(roadmapItem, level);
  return text ? `\n\n${text}` : "";
}

function lessonsSection(): string {
  const lessons = loadLessons();
  const block = workerLessonsPrompt(lessons);
  return block ? `\n\n${block}` : "";
}

/** The skill pack and the last few memory records of the job's type, when skill packs are switched on (RICK_SKILL_PACKS.json) and the type has a pack. */
function skillPackSection(task: WorkerLaunchTask): string {
  try {
    const home = resolveHermesHome() || process.env.HERMES_HOME || "";
    if (!home || !readPackConfig(home).enabled) return "";
    const repo = rickRepoRoot();
    const match = packForTask({ roadmap_item: task.roadmap_item, title: task.title }, loadPackIndex(repo));
    const pack = match ? readPack(repo, match.type) : null;
    return pack ? packPromptSection(pack, recentMemoryLines(home, pack.type), rulesLines(home, pack.type)) : "";
  } catch {
    return "";
  }
}

/** Default Cursor / Claude worker launch text (scheduler + tests). */
export function buildWorkerLaunchPrompt(task: WorkerLaunchTask): string {
  return `[Rick worker job] ${WORKER_EXTERNAL_CONTENT_POLICY}\n${WORKER_LEAST_PRIVILEGE_POLICY}\n${WORKER_SECRETS_POLICY}\n${WORKER_MCP_FIRST_POLICY}\n${WORKER_COST_CONTROL_POLICY}\n${WORKER_COST_EFFICIENCY_POLICY}\n${WORKER_RESEARCH_MARKETING_EXCELLENCE_POLICY}\n${WORKER_APPROVALS_POLICY}\n${task.title}\nroadmap_item=${task.roadmap_item}\ntask_id=${task.task_id}\n${workerProtectedPrompt()}\n\n${WORKER_PR_FILES_RULE}\n\n${WORKER_SHARED_FILES_RULE}\n\n${WORKER_SKILLS_SOURCE_RULE}\n\n${WORKER_LICENSE_RULE}\n\n${WORKER_HYBRID_COMPUTE_RULE}\n\n${WORKER_QUALITY_RULE}${loopFreezeSection(task.roadmap_item)}${lessonsSection()}${loadFeedbackSection(task)}${skillPackSection(task)}`;
}
