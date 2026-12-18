/**
 * The hidden checks. Each one runs on a COPY of the project (the model's files are never changed and the model never sees the
 * check), and the code the model wrote runs in the same no-network box the builder uses, never on the bare host:
 *   js     : node --test on a hidden test file
 *   kotlin : the model's .kt files plus a hidden JUnit4 class are compiled with the real Kotlin compiler (jars from the Gradle cache,
 *            no Gradle, no network) and run with JUnitCore
 *   web    : hidden cases replayed in the network-less headless browser (acceptance.ts)
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runAcceptanceCases } from "../rick-job-builder/acceptance";
import { copyProject } from "../rick-job-builder/look";
import { bwrapAvailable } from "../rick-local-worker/sandbox";
import { runInSandbox } from "../rick-local-worker/agent";
import { nodeRuntimeRoot } from "../rick-job-builder/preview";
import { buildAndroidProject, findAndroidToolchain } from "../rick-android/android";
import type { BenchmarkTask } from "./types";

export type OracleResult = { passed: boolean; skipped?: boolean; detail: string };

const ORACLE_TIMEOUT_MS = 120_000;

export type KotlinToolchain = { java: string; javaHome: string; cacheRoot: string; compilerClasspath: string; libClasspath: string; roBinds: string[] };

function findJar(dir: string, file: RegExp): string | null {
  const walk = (d: string): string | null => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return null;
    }
    for (const e of entries) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) {
        const r = walk(f);
        if (r) return r;
      } else if (file.test(e.name)) return f;
    }
    return null;
  };
  return walk(dir);
}

/** The Kotlin compiler and JUnit, found in the Gradle cache this machine already has. Null when anything is missing. */
export function findKotlinToolchain(): KotlinToolchain | null {
  const home = os.homedir();
  const cacheRoot = process.env.RICK_KOTLIN_CACHE || path.join(home, ".gradle", "caches", "modules-2", "files-2.1");
  let javaHome = process.env.RICK_JAVA_HOME || "";
  if (!javaHome) {
    const base = path.join(home, "rick-android-build");
    try {
      const d = fs.readdirSync(base).find((n) => /^jdk-17/.test(n));
      if (d) javaHome = path.join(base, d);
    } catch {
      /* none */
    }
  }
  const java = javaHome ? path.join(javaHome, "bin", "java") : "";
  if (!java || !fs.existsSync(java)) return null;
  const j = (rel: string, file: RegExp) => findJar(path.join(cacheRoot, rel), file);
  const compiler = j("org.jetbrains.kotlin/kotlin-compiler-embeddable/1.9.25", /^kotlin-compiler-embeddable-1\.9\.25\.jar$/);
  const stdlib = j("org.jetbrains.kotlin/kotlin-stdlib/1.9.25", /^kotlin-stdlib-1\.9\.25\.jar$/);
  const script = j("org.jetbrains.kotlin/kotlin-script-runtime/1.9.25", /^kotlin-script-runtime-1\.9\.25\.jar$/);
  const reflect = j("org.jetbrains.kotlin/kotlin-reflect/1.9.22", /^kotlin-reflect-1\.9\.22\.jar$/);
  const trove = j("org.jetbrains.intellij.deps/trove4j", /\.jar$/);
  const ann = j("org.jetbrains/annotations/13.0", /^annotations-13\.0\.jar$/);
  const coro = j("org.jetbrains.kotlinx/kotlinx-coroutines-core-jvm/1.7.3", /^kotlinx-coroutines-core-jvm-1\.7\.3\.jar$/);
  const junit = j("junit/junit/4.13.2", /^junit-4\.13\.2\.jar$/);
  const hamcrest = j("org.hamcrest/hamcrest-core/1.3", /^hamcrest-core-1\.3\.jar$/);
  if (![compiler, stdlib, script, reflect, trove, ann, coro, junit, hamcrest].every(Boolean)) return null;
  return {
    java, javaHome, cacheRoot,
    compilerClasspath: [compiler, stdlib, script, reflect, trove, ann, coro].join(":"),
    libClasspath: [stdlib, junit, hamcrest].join(":"),
    roBinds: [javaHome, cacheRoot],
  };
}

const sh = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
const BOX_ENV = (home: string) => ({ PATH: "/usr/local/bin:/usr/bin:/bin", HOME: home, LANG: "C.UTF-8" });

function listKotlinSources(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string, rel: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if ([".git", "node_modules", "build", ".gradle"].includes(e.name) || e.isSymbolicLink()) continue;
      const f = path.join(d, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (/^(test|tests|androidTest|testFixtures)$/i.test(e.name)) continue;
        walk(f, r);
      } else if (/\.kt$/.test(e.name) && !/Tests?\.kt$/.test(e.name)) {
        let text = "";
        try {
          text = fs.readFileSync(f, "utf8");
        } catch {
          continue;
        }
        if (/org\.junit|kotlin\.test/.test(text)) continue; // the model's own tests are not part of the solution
        out.push(f);
      }
    }
  };
  walk(dir, "");
  return out;
}

export async function runOracle(task: BenchmarkTask, repoPath: string): Promise<OracleResult> {
  try {
    const o = task.oracle;
    if (o.kind === "web") {
      if (!fs.existsSync(path.join(repoPath, "index.html"))) return { passed: false, detail: "no index.html was written" };
      const r = runAcceptanceCases(repoPath, o.cases);
      if (r.status === "could_not_run") return { passed: false, skipped: true, detail: r.reason };
      if (r.status === "none") return { passed: false, detail: r.reason };
      const bad = r.cases.filter((c) => !c.passed);
      return { passed: r.status === "passed", detail: bad.length ? bad.map((c) => `${c.name}: ${c.failures[0] ?? "failed"}`).join(" | ").slice(0, 400) : "all cases passed" };
    }
    if (!bwrapAvailable()) return { passed: false, skipped: true, detail: "the sandbox is not available on this machine" };
    if (o.kind === "android") {
      if (!findAndroidToolchain()) return { passed: false, skipped: true, detail: "the Android build tools were not found on this machine" };
      const w = fs.mkdtempSync(path.join(os.tmpdir(), "rick-bench-android-"));
      try {
        const copy = path.join(w, "p");
        copyTreeForOracle(repoPath, copy);
        // The model's own tests are not the judge: they are removed and the hidden test is put in their place.
        const testDir = path.join(copy, "app", "src", "test");
        fs.rmSync(testDir, { recursive: true, force: true });
        fs.mkdirSync(path.join(testDir, "kotlin", "com", "rickapp", "app"), { recursive: true });
        fs.writeFileSync(path.join(testDir, "kotlin", "com", "rickapp", "app", "HiddenLogicTest.kt"), o.testSource, "utf8");
        if (!fs.existsSync(path.join(copy, "app", "build.gradle.kts"))) return { passed: false, detail: "there is no Android project (app/build.gradle.kts is missing)" };
        const b = await buildAndroidProject(copy);
        if (!b.ran) return { passed: false, skipped: true, detail: b.reason ?? "the build could not run" };
        return { passed: b.ok, detail: b.ok ? "builds an APK and the hidden tests passed" : b.tail.replace(/\s+/g, " ").slice(0, 300) };
      } finally {
        fs.rmSync(w, { recursive: true, force: true });
      }
    }
    const work = fs.mkdtempSync(path.join(os.tmpdir(), "rick-bench-oracle-"));
    try {
      const copy = path.join(work, "p");
      const c = copyProject(repoPath, copy);
      if (!c.ok) return { passed: false, detail: c.reason ?? "could not copy the project" };
      if (o.kind === "js") {
        fs.writeFileSync(path.join(copy, "__hidden.test.js"), o.testFile, "utf8");
        if (!fs.existsSync(path.join(copy, "solution.js"))) return { passed: false, detail: "no solution.js was written" };
        const r = await runInSandbox({ workdir: copy, workdirMode: "rw", roBinds: [nodeRuntimeRoot()], unshareNet: true, env: BOX_ENV(copy), argv: [process.execPath, "--test", "__hidden.test.js"], timeoutMs: ORACLE_TIMEOUT_MS });
        return { passed: r.exitCode === 0 && !r.timedOut, detail: r.exitCode === 0 ? "hidden tests passed" : (r.timedOut ? "timed out: " : "") + firstFailure(r.out) };
      }
      const tc = findKotlinToolchain();
      if (!tc) return { passed: false, skipped: true, detail: "no Kotlin compiler or JUnit found in the Gradle cache on this machine" };
      const sources = listKotlinSources(copy);
      if (!sources.length) return { passed: false, detail: "no Kotlin file was written" };
      fs.writeFileSync(path.join(copy, "__HiddenSolutionTest.kt"), o.testSource, "utf8");
      const out = path.join(copy, "__out");
      fs.mkdirSync(out);
      const script =
        `${sh(tc.java)} -Xmx1g -cp ${sh(tc.compilerClasspath)} org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -cp ${sh(tc.libClasspath)} -d ${sh(out)} ${[...sources, path.join(copy, "__HiddenSolutionTest.kt")].map(sh).join(" ")} 2>&1 | tail -15; ` +
        `[ -d ${sh(path.join(out, "bench"))} ] || { echo COMPILE_FAILED; exit 3; }; ` +
        `${sh(tc.java)} -cp ${sh(out + ":" + tc.libClasspath)} org.junit.runner.JUnitCore ${sh(o.testClass)} 2>&1 | tail -25`;
      const r = await runInSandbox({ workdir: copy, workdirMode: "rw", roBinds: tc.roBinds, unshareNet: true, env: BOX_ENV(copy), argv: ["/bin/sh", "-c", script], timeoutMs: ORACLE_TIMEOUT_MS });
      if (r.timedOut) return { passed: false, detail: "timed out" };
      if (/COMPILE_FAILED/.test(r.out)) return { passed: false, detail: "did not compile: " + r.out.replace(/\s+/g, " ").slice(0, 300) };
      return { passed: /\nOK \(\d+ tests?\)/.test("\n" + r.out), detail: /OK \(/.test(r.out) ? "hidden tests passed" : r.out.replace(/\s+/g, " ").slice(-300) };
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  } catch (e) {
    return { passed: false, skipped: true, detail: e instanceof Error ? e.message : String(e) };
  }
}

function firstFailure(out: string): string {
  const lines = out.split("\n").map((l) => l.trim()).filter((l) => /not ok|Error|expected|actual|Cannot find|is not a function/i.test(l));
  return (lines.slice(0, 3).join(" | ") || out.slice(-200)).slice(0, 300);
}

function copyTreeForOracle(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if ([".git", "build", ".gradle", "node_modules", ".rick-out"].includes(e.name) || e.isSymbolicLink()) continue;
    const s = path.join(src, e.name);
    const d = path.join(dest, e.name);
    if (e.isDirectory()) copyTreeForOracle(s, d);
    else if (e.isFile()) fs.copyFileSync(s, d);
  }
}
