import { JS_TASKS } from "./tasks-js";
import { KOTLIN_TASKS } from "./tasks-kotlin";
import { WEB_TASKS } from "./tasks-web";
import type { BenchmarkTask } from "./types";

export type { BenchmarkTask } from "./types";
export const BENCHMARK_TASKS: BenchmarkTask[] = [...WEB_TASKS, ...JS_TASKS, ...KOTLIN_TASKS];
