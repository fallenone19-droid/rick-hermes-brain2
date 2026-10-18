/**
 * agent_inspector: the one manager whose only job is to judge. It inspects a worker's pull request BEFORE the Supervisor gate by
 * running Claude Code headless in a read-only throwaway checkout, against the inspection rubric. PASS needs grade B or better.
 */
export type Grade = "A" | "B" | "C" | "D" | "F";

export const PASS_GRADES: readonly Grade[] = ["A", "B"];

export type InspectionVerdict = {
  schemaVersion: 1;
  pr: number;
  branch: string;
  roadmapItem: string;
  /** PASS only when the grade is A or B. Computed here, never taken from the model's own word. */
  verdict: "PASS" | "FAIL";
  grade: Grade;
  /** What is wrong, one plain sentence per problem. Empty on a clean A. */
  wrong: string[];
  /** Exactly how to fix it: file names, numbers. */
  fix: string[];
  /** How the worker proves it is fixed. */
  check: string[];
  /** The lesson number it matches, or "new". */
  lesson: string;
  /** Mistake pattern, 3 to 6 words. */
  pattern: string;
  /** What the inspector actually ran or opened (evidence). */
  ran: string[];
  model: string;
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
  inspectedAt: string;
  headSha: string;
  /** Skill pack of the item type and the score of EVERY rubric line (pass or the exact miss); absent when packs are off. */
  packType?: string;
  rubric?: Array<{ line: string; result: "pass" | "miss"; evidence: string }>;
  /** Commands the inspector tried and was refused. Shown beside the verdict so a too-tight allow-list is noticed. */
  denials: string[];
};

export type RunnerResult =
  | { kind: "ok"; text: string; model: string; tokensIn: number; tokensOut: number; costUsd: number | null; /** Tool calls Claude was refused, as `Tool: command` (first 120 characters). A refused command means the inspection may be incomplete. */ denials?: string[] }
  /** Claude cannot be used right now: the limit is hit, or it is not signed in. Nothing may pass; the job waits. */
  | { kind: "unavailable"; reason: "LIMIT" | "NOT_SIGNED_IN" | "ERROR"; detail: string; /** What a model that could not finish had already cost (OpenAI Inspector): still counted toward the test cap. */ spentUsd?: number };

export type InspectorRunner = {
  id: string;
  /** `scratchDir` is a second throwaway copy where the inspector may edit files (to break a line and watch a test fail). `cwd` is never editable. */
  run: (opts: { prompt: string; cwd: string; scratchDir?: string; timeoutMs: number }) => Promise<RunnerResult>;
};

export type InspectOutcome =
  | { kind: "verdict"; verdict: InspectionVerdict }
  | { kind: "queued"; reason: "LIMIT" | "NOT_SIGNED_IN" | "ERROR"; detail: string }
  /** The inspector changed the checkout, or answered in a way that cannot be read: treated as FAIL closed, never as a pass. */
  | { kind: "invalid"; detail: string };

export type InspectorConfig = {
  /** Ships OFF. While off the doctor behaves exactly as before. */
  enabled: boolean;
  passGrade: "A" | "B";
  timeoutMinutes: number;
};

export const INSPECTOR_DEFAULTS: InspectorConfig = { enabled: false, passGrade: "B", timeoutMinutes: 20 };
