/**
 * Consumer adapters — coding / books / video / data.
 * Stage 1 implements coding acceptance; others are prepared hooks.
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  ensureExecutionDirs,
  executionFixturesRoot,
} from "./roots";
import { executeLocal, executeWithRepair } from "./engine";
import type { CodingAcceptanceResult } from "./types";

export async function prepareCodingFixture(opts?: {
  broken?: boolean;
}): Promise<{ dir: string; entryPath: string; testPath: string }> {
  await ensureExecutionDirs();
  const dir = path.join(executionFixturesRoot(), "coding-task");
  await fs.mkdir(path.join(dir, "src"), { recursive: true });

  const entry = opts?.broken
    ? `// Fixture app — greet intentionally broken for repair demo
function greet(name) {
  return "hi"; // missing name
}
module.exports = { greet };
`
    : `// Fixture app
function greet(name) {
  return "Hello, " + name + "!";
}
module.exports = { greet };
`;

  const test = `const assert = require("assert");
const { greet } = require("./src/index.js");
try {
  assert.strictEqual(greet("Rick"), "Hello, Rick!");
  console.log("1 passed");
  process.exit(0);
} catch (e) {
  console.error("1 failed");
  console.error(e.message);
  process.exit(1);
}
`;

  const build = `const fs = require("fs");
const path = require("path");
const src = fs.readFileSync(path.join(__dirname, "src/index.js"), "utf8");
if (!src.includes("function greet")) {
  console.error("Build failed: greet missing");
  process.exit(1);
}
fs.mkdirSync(path.join(__dirname, "dist"), { recursive: true });
fs.writeFileSync(path.join(__dirname, "dist/index.js"), src);
console.log("build ok");
process.exit(0);
`;

  await fs.writeFile(path.join(dir, "src/index.js"), entry, "utf8");
  await fs.writeFile(path.join(dir, "test.js"), test, "utf8");
  await fs.writeFile(path.join(dir, "build.js"), build, "utf8");
  await fs.writeFile(
    path.join(dir, "package.json"),
    JSON.stringify(
      {
        name: "rick-exec-coding-fixture",
        private: true,
        scripts: { test: "node test.js", build: "node build.js" },
      },
      null,
      2,
    ),
    "utf8",
  );

  return {
    dir,
    entryPath: path.join(dir, "src/index.js"),
    testPath: path.join(dir, "test.js"),
  };
}

/** Core Stage 1 acceptance: add feature → test → repair → build → verify. */
export async function runCodingAcceptanceScenario(): Promise<CodingAcceptanceResult> {
  const fixture = await prepareCodingFixture({ broken: true });

  return executeWithRepair({
    description: "Add greet feature and verify",
    workingDirectory: fixture.dir,
    testCommand: "node",
    testArgs: ["test.js"],
    buildCommand: "node",
    buildArgs: ["build.js"],
    // First cycle: broken greet fails tests → repair to correct implementation
    repairPatches: [
      {
        path: fixture.entryPath,
        ops: [
          {
            search: 'return "hi"; // missing name',
            replace: 'return "Hello, " + name + "!";',
          },
        ],
      },
    ],
    maxRepairCycles: 3,
    verificationExtra: [
      {
        kind: "FILE_EXISTS",
        description: "dist artifact",
        path: path.join(fixture.dir, "dist/index.js"),
      },
    ],
  });
}

/** Unfixable fixture for repair-limit test. */
export async function runUnfixableRepairScenario(): Promise<CodingAcceptanceResult> {
  const fixture = await prepareCodingFixture({ broken: true });
  // Patches that don't fix the assertion
  return executeWithRepair({
    description: "Unfixable on purpose",
    workingDirectory: fixture.dir,
    testCommand: "node",
    testArgs: ["test.js"],
    repairPatches: [
      {
        path: fixture.entryPath,
        ops: [
          {
            search: 'return "hi"; // missing name',
            replace: 'return "hey"; // still wrong',
          },
        ],
      },
      {
        path: fixture.entryPath,
        ops: [
          {
            search: 'return "hey"; // still wrong',
            replace: 'return "nope"; // still wrong',
          },
        ],
      },
    ],
    maxRepairCycles: 2,
  });
}

export async function booksConsumerPrepareManuscriptDir(
  projectSlug: string,
): Promise<{ dir: string }> {
  const dir = path.join(executionFixturesRoot(), "books", projectSlug);
  await fs.mkdir(dir, { recursive: true });
  await executeLocal({
    actionType: "WRITE_FILE",
    description: "Create chapter stub",
    targetPaths: [path.join(dir, "chapter-01.md")],
    content: `# Chapter 1\n\n(stub — books consumer prepared)\n`,
    workflow: "books",
  });
  return { dir };
}

export async function videoConsumerPrepareShotList(
  projectSlug: string,
): Promise<{ path: string }> {
  const p = path.join(executionFixturesRoot(), "video", projectSlug, "shot-list.md");
  await executeLocal({
    actionType: "WRITE_FILE",
    description: "Create shot list stub",
    targetPaths: [p],
    content: `# Shot list\n\n1. Wide establishing\n2. Product close-up\n`,
    workflow: "video",
  });
  return { path: p };
}

export async function dataConsumerTransformJson(opts: {
  inputRel: string;
  outputRel: string;
  content: string;
}): Promise<{ outPath: string }> {
  const dir = path.join(executionFixturesRoot(), "data");
  await fs.mkdir(dir, { recursive: true });
  const inPath = path.join(dir, opts.inputRel);
  const outPath = path.join(dir, opts.outputRel);
  await executeLocal({
    actionType: "WRITE_FILE",
    description: "Write input dataset",
    targetPaths: [inPath],
    content: opts.content,
    workflow: "data",
  });
  const parsed = JSON.parse(opts.content) as unknown;
  const deduped = Array.isArray(parsed)
    ? [...new Set(parsed.map((x) => JSON.stringify(x)))].map((s) =>
        JSON.parse(s),
      )
    : parsed;
  await executeLocal({
    actionType: "GENERATE_ARTIFACT",
    description: "Write transformed dataset",
    targetPaths: [outPath],
    content: JSON.stringify(deduped, null, 2),
    workflow: "data",
  });
  return { outPath };
}
