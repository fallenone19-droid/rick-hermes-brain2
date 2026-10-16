export const RICK_EVALS_SCHEMA_VERSION = 1;
export const RICK_EVALS_FIXTURE_SET_VERSION = "2026-10-16-real";

export const RICK_EVAL_AREAS = [
  "code",
  "books",
  "listings",
  "video_scripts",
  "research",
] as const;

export type RickEvalArea = (typeof RICK_EVAL_AREAS)[number];

export type RickEvalCaseResult = {
  id: string;
  area: RickEvalArea;
  score: number;
  passed: boolean;
  checks: { id: string; pass: boolean; detail: string }[];
};

export type RickEvalAreaResult = {
  area: RickEvalArea;
  score: number;
  passed: boolean;
  cases: RickEvalCaseResult[];
};

export type RickEvalReport = {
  schemaVersion: number;
  fixtureSetVersion: string;
  /** model_run = a real model was given the fixed tasks. rubric_self_check = the old golden-string check (never a model score). */
  runKind?: "model_run" | "rubric_self_check";
  /** Which model wrote the answers that were graded. */
  modelId?: string;
  graderSelfTest?: { ok: boolean; problems: string[] };
  startedAt: string;
  finishedAt: string;
  ok: boolean;
  overallScore: number;
  areas: RickEvalAreaResult[];
  note: string;
};

export type RickEvalLatestFile = RickEvalReport & {
  kind: "rick_evals_latest_v1";
};
