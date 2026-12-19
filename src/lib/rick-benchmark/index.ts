import { JS_TASKS } from "./tasks-js";
import { KOTLIN_TASKS } from "./tasks-kotlin";
import { WEB_TASKS } from "./tasks-web";
import { ANDROID_HELDOUT_TASKS, ANDROID_TASKS } from "./tasks-android";
import { WEB2_TASKS } from "./tasks-web2";
import type { BenchmarkTask } from "./types";

export type { BenchmarkTask } from "./types";
export const TIER1_TASKS: BenchmarkTask[] = [...WEB_TASKS, ...JS_TASKS, ...KOTLIN_TASKS].map((t) => ({ ...t, tier: 1 as const }));
export const BENCHMARK_TASKS: BenchmarkTask[] = [...TIER1_TASKS, ...WEB2_TASKS, ...ANDROID_TASKS, ...ANDROID_HELDOUT_TASKS];
