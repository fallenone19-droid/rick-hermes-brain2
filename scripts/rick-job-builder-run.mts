#!/usr/bin/env -S npx tsx
/**
 * Level 2: runs ONE build turn for one Job (Michael, 2026-12-17). Control Center (plain JS) cannot import the
 * rick-job-builder TypeScript modules directly, so it spawns this instead and reads the one JSON line it prints.
 *   npx tsx scripts/rick-job-builder-run.mts --repo-path <job repo> --jobs-repo-root <job-repos dir> --instruction "<text>"
 * Always prints exactly one JSON line to stdout (BuildTurnResult, or {ok:false, refusalReason:"error", detail}) and
 * exits 0 on ok:true, 1 otherwise. Never throws past this wrapper: a crash would otherwise look like silence to Michael.
 */
import { runBuildTurnWithRepair } from "../src/lib/rick-job-builder/builder";
import { runAcceptance } from "../src/lib/rick-job-builder/acceptance";
import { lookAndScore } from "../src/lib/rick-job-builder/look";
import { describePipeline, detectProjectKind, routedAsk, runPipeline, type PipelineInfo } from "../src/lib/rick-job-builder/pipeline";
import { androidBuildAvailable, describeApk, findAndroidToolchain, wantsAndroid } from "../src/lib/rick-android/android";
import { lintNote } from "../src/lib/rick-android/lint";
import { buildRelease, releaseNote, releaseWanted, type ReleaseResult } from "../src/lib/rick-android/release";
import { hermesHomeDir } from "../src/lib/rick-job-builder/routing";
import { askClarifyingQuestions, personsWords, combineRequestAndAnswers, questionsToNote, renderQuestions, skipsClarify } from "../src/lib/rick-job-builder/clarify";

const argv = process.argv.slice(2);
const arg = (name: string): string | null => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : null;
};

const repoPath = arg("--repo-path");
const jobsRepoRoot = arg("--jobs-repo-root");
const rawInstruction = arg("--instruction");
// --clarified '{"request":"...","questions":["..."]}': --instruction is the person's ANSWER to Rick's questions; the build gets all three together.
let instruction = rawInstruction;
const clarifiedArg = arg("--clarified");
if (rawInstruction && clarifiedArg) {
  try {
    const c = JSON.parse(clarifiedArg) as { request?: unknown; questions?: unknown };
    if (typeof c.request === "string" && Array.isArray(c.questions)) instruction = combineRequestAndAnswers(c.request, c.questions.map(String), rawInstruction);
  } catch {
    // unreadable: build from the answer alone rather than not at all
  }
}
if (!repoPath || !jobsRepoRoot || !instruction) {
  console.log(JSON.stringify({ ok: false, refusalReason: "error", detail: "give --repo-path, --jobs-repo-root and --instruction" }));
  process.exit(1);
}

// --clarify: ask first (clarify.ts). Prints {ok:true, clarify:{questions}} and builds nothing. No questions (model unreachable, bad
// answer, or an Android request on a machine without the tools, which the build itself refuses with a plain message) means "just build".
if (argv.includes("--clarify")) {
  try {
    const androidWithoutTools = wantsAndroid(instruction) && !androidBuildAvailable();
    const { questions } = androidWithoutTools || skipsClarify(instruction) ? { questions: [] as string[] } : await askClarifyingQuestions(instruction, routedAsk(process.env.OLLAMA_API_KEY ?? ""));
    console.log(JSON.stringify({ ok: true, clarify: { questions, note: questionsToNote(questions), message: questions.length ? renderQuestions(questions) : "" } }));
    process.exit(0);
  } catch (e) {
    console.log(JSON.stringify({ ok: true, clarify: { questions: [] }, detail: e instanceof Error ? e.message : String(e) }));
    process.exit(0);
  }
}

try {
  // Plan, build step by step, review (pipeline.ts). Stays OFF until the benchmark shows it helps: RICK_BUILD_PIPELINE=1 turns it on.
  let pipelineInfo: PipelineInfo | undefined;
  let result;
  // An Android request (or an Android project already in this job) always takes the pipeline: only it knows how to compile one.
  const androidJob = (wantsAndroid(instruction) && androidBuildAvailable()) || detectProjectKind(repoPath) === "android";
  // Asked for Android (or already an Android project) but the tools are not here: say so, never quietly hand back a web page.
  if ((wantsAndroid(instruction) || detectProjectKind(repoPath) === "android") && !androidBuildAvailable()) {
    console.log(JSON.stringify({ ok: false, refusalReason: "error", detail: "this needs the Android build tools (JDK, Gradle, SDK) and the sandbox, which are not available on this machine, so nothing was built" }));
    process.exit(1);
  }
  if (process.env.RICK_BUILD_PIPELINE !== "1" && !androidJob) {
    result = await runBuildTurnWithRepair({ repoPath, jobsRepoRoot, instruction }, undefined, runAcceptance);
  } else {
    const piped = await runPipeline({ repoPath, jobsRepoRoot, instruction }, { ask: routedAsk(process.env.OLLAMA_API_KEY ?? "") });
    result = piped.result;
    pipelineInfo = piped.pipeline;
  }
  // Eyes + score record, as one tested function. Never allowed to break the build's own result.
  let extra: Record<string, unknown> = {};
  try {
    extra = lookAndScore({ repoPath, jobsRepoRoot, result, instruction });
  } catch {
    // the check is an extra; a failure in it must never turn a finished build into a failed one
  }
  // A release (signed APK and App Bundle, version number, Play checklist) only when the person's own words ask for one, and only for an app that built and passed.
  let release: ReleaseResult | null = null;
  try {
    const tool = findAndroidToolchain();
    if (tool && hermesHomeDir() && releaseWanted({ result, personsText: personsWords(instruction) })) {
      release = await buildRelease(repoPath, { hermesHome: hermesHomeDir(), tool });
    }
  } catch {
    // a release that could not be made is reported by its own note; it never turns a finished build into a failed one
  }
  const out: Record<string, unknown> = { ...result, ...extra, ...(release ? { release } : {}), ...(pipelineInfo ? { pipeline: pipelineInfo, pipelineNote: describePipeline(pipelineInfo) + (result.ok && result.android ? describeApk(result.android) + lintNote(result.android.lint) : "") + releaseNote(release) } : {}) };
  console.log(JSON.stringify(out));
  process.exit(result.ok ? 0 : 1);
} catch (e) {
  console.log(JSON.stringify({ ok: false, refusalReason: "error", detail: e instanceof Error ? e.message : String(e) }));
  process.exit(1);
}
