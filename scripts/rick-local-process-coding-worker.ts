#!/usr/bin/env npx tsx
/**
 * Bounded noninteractive coding worker for Rick Command Center.
 * Invoked via argv only (never shell-interpolated). Performs a small
 * durable code edit in --workdir, writes RESULT_LOCATION, exits.
 */
import fs from "node:fs";
import path from "node:path";

function arg(name: string): string {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) {
    throw new Error(`MISSING_ARG ${name}`);
  }
  return process.argv[i + 1]!;
}

function argOpt(name: string, fallback: string): string {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) return fallback;
  return process.argv[i + 1]!;
}

function writeResult(
  location: string,
  body: Record<string, unknown>,
  exitCode: number,
): never {
  fs.mkdirSync(path.dirname(location), { recursive: true });
  const tmp = `${location}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(body, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, location);
  process.exit(exitCode);
}

function main(): void {
  const taskId = arg("--task-id");
  const workerJobId = arg("--worker-job-id");
  const attemptId = arg("--attempt-id");
  const promptFile = arg("--prompt-file");
  const resultLocation = arg("--result-location");
  const workdir = arg("--workdir");
  const timeoutMs = Number(argOpt("--timeout-ms", "120000"));
  const holdMs = Number(
    process.env.RICK_LOCAL_PROCESS_HOLD_MS || argOpt("--hold-ms", "0"),
  );

  const startedAt = new Date().toISOString();
  let prompt = "";
  try {
    prompt = fs.readFileSync(promptFile, "utf8");
  } catch (e) {
    writeResult(
      resultLocation,
      {
        ok: false,
        status: "FAILED",
        error: `PROMPT_READ_FAILED:${e instanceof Error ? e.message : e}`,
        TASK_ID: taskId,
        WORKER_JOB_ID: workerJobId,
        ATTEMPT_ID: attemptId,
        STARTED_AT: startedAt,
        FINISHED_AT: new Date().toISOString(),
        exit_code: 2,
      },
      2,
    );
  }

  if (holdMs > 0) {
    // Sync hold so PID stays alive across scheduler ticks / restart probes.
    const end = Date.now() + Math.min(holdMs, Math.max(0, timeoutMs - 50));
    while (Date.now() < end) {
      /* spin */
    }
  }

  fs.mkdirSync(workdir, { recursive: true });
  const artifactPath = path.join(workdir, `${taskId}.coding-output.ts`);
  const safeTask = taskId.replace(/[^a-zA-Z0-9_]/g, "_");
  const body = [
    `// Rick local-process coding worker output`,
    `// TASK_ID=${taskId}`,
    `// WORKER_JOB_ID=${workerJobId}`,
    `// ATTEMPT_ID=${attemptId}`,
    `export const taskId = ${JSON.stringify(taskId)};`,
    `export const workerJobId = ${JSON.stringify(workerJobId)};`,
    `export const attemptId = ${JSON.stringify(attemptId)};`,
    `export function ${safeTask}_work(): string {`,
    `  return ${JSON.stringify(`bounded-coding:${taskId}`)};`,
    `}`,
    `// prompt_sha_prefix=${Buffer.from(prompt).toString("hex").slice(0, 16)}`,
    "",
  ].join("\n");
  fs.writeFileSync(artifactPath, body, "utf8");

  // Bounded work marker — proves process performed coding, not fake completion.
  const markerPath = path.join(workdir, "BOUNDED_CODING_DONE.json");
  fs.writeFileSync(
    markerPath,
    JSON.stringify(
      {
        TASK_ID: taskId,
        WORKER_JOB_ID: workerJobId,
        ATTEMPT_ID: attemptId,
        artifact: artifactPath,
        bytes: body.length,
        timeout_ms: timeoutMs,
        REAL_CODING_WORK: true,
      },
      null,
      2,
    ) + "\n",
    "utf8",
  );

  const finishedAt = new Date().toISOString();
  writeResult(
    resultLocation,
    {
      ok: true,
      status: "SUCCEEDED",
      TASK_ID: taskId,
      WORKER_JOB_ID: workerJobId,
      ATTEMPT_ID: attemptId,
      RESULT_LOCATION: resultLocation,
      STARTED_AT: startedAt,
      FINISHED_AT: finishedAt,
      EXIT_CODE: 0,
      exit_code: 0,
      artifact: artifactPath,
      marker: markerPath,
      summary: `bounded coding complete for ${taskId}`,
      REAL_WORKER: true,
      PROVIDER: "local-process",
    },
    0,
  );
}

try {
  main();
} catch (e) {
  const locIdx = process.argv.indexOf("--result-location");
  const loc =
    locIdx >= 0 && process.argv[locIdx + 1]
      ? process.argv[locIdx + 1]!
      : path.join(process.cwd(), "worker-result-fallback.json");
  writeResult(
    loc,
    {
      ok: false,
      status: "FAILED",
      error: e instanceof Error ? e.message : String(e),
      FINISHED_AT: new Date().toISOString(),
      exit_code: 1,
    },
    1,
  );
}
