import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, test } from "node:test";
import { gateTaskOutcome } from "./build";
import { runReportCard } from "./run";
import { datasetSize } from "./training";

const here = path.dirname(fileURLToPath(import.meta.url));
const doctorPath = path.resolve(here, "../../../scripts/rick-loop-doctor.mts");
const runPath = path.join(here, "run.ts");

const gate = (pr: number, status: string, created: string, extra: Record<string, unknown> = {}) => ({
  pr_number: pr,
  roadmap_item: `item-${pr}`,
  branch: "cursor/x",
  status,
  created_at: created,
  supervisor_verdict: status === "DENIED" ? "DENIED" : "APPROVE",
  changed_files: ["src/a.ts"],
  ...extra,
});

function ledgerIn(home: string) {
  const ledgerPath = path.join(home, "ROADMAP_TASKS.json");
  fs.writeFileSync(
    ledgerPath,
    `${JSON.stringify({
      schemaVersion: 1,
      kind: "roadmap_task_ledger_v1",
      tasks: [],
      hourly_unattended_polling: "OFF",
      liveness_invariant_enforced: "YES",
      updated_at: "2026-10-10T00:00:00Z",
    })}\n`,
    "utf8",
  );
  return ledgerPath;
}

describe("wiring (L-040: training capture runs in the real doctor pass)", () => {
  const doctor = fs.readFileSync(doctorPath, "utf8");

  it("imports runReportCard from the report-card runner", () => {
    assert.match(doctor, /import\s*\{\s*runReportCard\s*\}\s*from\s*["']\.\.\/src\/lib\/rick-report-card\/run["']/);
  });

  it("gradeNewLandings calls runReportCard (every pass saves scrubbed examples outside the repo)", () => {
    const block = doctor.slice(doctor.indexOf("async function gradeNewLandings"), doctor.indexOf("async function queueLessonFixTasks"));
    const call = block.indexOf("await runReportCard(");
    assert.ok(call > 0, "gradeNewLandings must call runReportCard");
    assert.match(block, /maxNew:\s*10/);
    assert.match(block, /allowReopen:\s*true/);
  });

  it("the main doctor pass awaits gradeNewLandings", () => {
    assert.match(doctor, /await gradeNewLandings\(now\)/);
  });
});

test("runReportCard writes scrubbed training examples under HERMES_HOME (real producer path)", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "rc-run-"));
  const vault = fs.mkdtempSync(path.join(os.tmpdir(), "rc-vault-"));
  const gateDir = path.join(home, "gates");
  fs.mkdirSync(gateDir, { recursive: true });
  fs.writeFileSync(
    path.join(gateDir, "gate-42.json"),
    `${JSON.stringify({
      pr_number: 42,
      roadmap_item: "income-x",
      branch: "cursor/x",
      status: "CONSUMED",
      created_at: "2026-10-10T10:00:00Z",
      consumed_at: "2026-10-10T11:00:00Z",
      supervisor_verdict: "APPROVE",
      changed_files: ["src/a.ts"],
    })}\n`,
    "utf8",
  );
  const prevLedger = process.env.RICK_ROADMAP_TASKS_PATH;
  process.env.RICK_ROADMAP_TASKS_PATH = ledgerIn(home);
  try {
    const summary = await runReportCard({
      hermesHome: home,
      vaultDir: vault,
      gateDir,
      describe: () => "## Summary\n\nShipped the feature.\n\n## Test plan\n\n- [x] `npm run test:clean` on report-card tests\n",
      allowReopen: false,
    });
    assert.equal(summary.graded, 1);
    assert.equal(summary.examples, 1);
    const size = datasetSize(home);
    assert.equal(size.good + size.negative, 1);
    assert.ok(
      fs.existsSync(path.join(home, "rick-training-dataset", "negative", "pr-42.json")),
      "provisional (process-only) grades are negative until an inspection says otherwise",
    );
    const runSrc = fs.readFileSync(runPath, "utf8");
    assert.match(runSrc, /for \(const ex of plan\.examples\)/);
    assert.match(runSrc, /saveExample\(opts\.hermesHome, ex\)/);
    assert.match(runSrc, /planFailedCaptures/);
  } finally {
    if (prevLedger === undefined) delete process.env.RICK_ROADMAP_TASKS_PATH;
    else process.env.RICK_ROADMAP_TASKS_PATH = prevLedger;
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(vault, { recursive: true, force: true });
  }
});

test("failed capture is capped at maxNew describe calls per pass", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "rc-fail-cap-"));
  const vault = fs.mkdtempSync(path.join(os.tmpdir(), "rc-vault-"));
  const gateDir = path.join(home, "gates");
  fs.mkdirSync(gateDir, { recursive: true });
  for (let i = 0; i < 15; i++) {
    fs.writeFileSync(path.join(gateDir, `denied-${i}.json`), `${JSON.stringify(gate(500 + i, "DENIED", `2026-10-10T10:${String(i).padStart(2, "0")}:00Z`))}\n`);
  }
  const prevLedger = process.env.RICK_ROADMAP_TASKS_PATH;
  process.env.RICK_ROADMAP_TASKS_PATH = ledgerIn(home);
  let describeCalls = 0;
  try {
    const summary1 = await runReportCard({
      hermesHome: home,
      vaultDir: vault,
      gateDir,
      maxNew: 10,
      describe: () => {
        describeCalls += 1;
        return "## Summary\n\nFailed task.\n";
      },
      allowReopen: false,
    });
    assert.equal(describeCalls, 10, "first pass caps failed fetches at maxNew");
    assert.equal(summary1.examples, 10);
    const summary2 = await runReportCard({
      hermesHome: home,
      vaultDir: vault,
      gateDir,
      maxNew: 10,
      describe: () => {
        describeCalls += 1;
        return "## Summary\n\nFailed task.\n";
      },
      allowReopen: false,
    });
    assert.equal(describeCalls, 15, "second pass picks up the remaining failed gates");
    assert.equal(summary2.examples, 5);
    assert.equal(datasetSize(home).negative, 15);
  } finally {
    if (prevLedger === undefined) delete process.env.RICK_ROADMAP_TASKS_PATH;
    else process.env.RICK_ROADMAP_TASKS_PATH = prevLedger;
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(vault, { recursive: true, force: true });
  }
});

test("a refused PR is not fetched again on the next pass", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "rc-refuse-"));
  const vault = fs.mkdtempSync(path.join(os.tmpdir(), "rc-vault-"));
  const gateDir = path.join(home, "gates");
  fs.mkdirSync(gateDir, { recursive: true });
  fs.writeFileSync(path.join(gateDir, "d.json"), `${JSON.stringify(gate(900, "DENIED", "2026-10-10T10:00:00Z"))}\n`);
  const prevLedger = process.env.RICK_ROADMAP_TASKS_PATH;
  process.env.RICK_ROADMAP_TASKS_PATH = ledgerIn(home);
  let describeCalls = 0;
  const dirty = () => {
    describeCalls += 1;
    return `## Summary\n\n${"Z9".repeat(30)}\n`;
  };
  try {
    const s1 = await runReportCard({ hermesHome: home, vaultDir: vault, gateDir, describe: dirty, allowReopen: false });
    assert.equal(s1.examples, 0);
    assert.equal(s1.refusals, 1);
    assert.ok(fs.existsSync(path.join(home, "rick-training-dataset", "refused.json")));
    const s2 = await runReportCard({ hermesHome: home, vaultDir: vault, gateDir, describe: dirty, allowReopen: false });
    assert.equal(s2.examples, 0);
    assert.equal(s2.refusals, 0);
    assert.equal(describeCalls, 1, "second runReportCard must not call describe for a refused PR");
  } finally {
    if (prevLedger === undefined) delete process.env.RICK_ROADMAP_TASKS_PATH;
    else process.env.RICK_ROADMAP_TASKS_PATH = prevLedger;
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(vault, { recursive: true, force: true });
  }
});

test("STALE then CONSUMED ends with only good/ (failed negative dropped on landing)", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "rc-stale-land-"));
  const vault = fs.mkdtempSync(path.join(os.tmpdir(), "rc-vault-"));
  const gateDir = path.join(home, "gates");
  fs.mkdirSync(gateDir, { recursive: true });
  const writeGates = (files: Record<string, unknown>[]) => {
    for (const f of fs.readdirSync(gateDir)) fs.unlinkSync(path.join(gateDir, f));
    files.forEach((g, i) => fs.writeFileSync(path.join(gateDir, `g-${i}.json`), `${JSON.stringify(g)}\n`));
  };
  writeGates([gate(700, "STALE", "2026-10-10T09:00:00Z")]);
  const prevLedger = process.env.RICK_ROADMAP_TASKS_PATH;
  process.env.RICK_ROADMAP_TASKS_PATH = ledgerIn(home);
  const describe = () => "## Summary\n\nWork.\n\n## Test plan\n\n- [x] `npm test`\n";
  try {
    const s1 = await runReportCard({ hermesHome: home, vaultDir: vault, gateDir, describe, allowReopen: false });
    assert.equal(s1.examples, 1);
    const neg = path.join(home, "rick-training-dataset", "negative", "pr-700.json");
    assert.ok(fs.existsSync(neg));
    const failedBlob = JSON.parse(fs.readFileSync(neg, "utf8")) as { outcome: string };
    assert.equal(failedBlob.outcome, "failed");
    writeGates([gate(700, "STALE", "2026-10-10T09:00:00Z"), gate(700, "CONSUMED", "2026-10-10T11:00:00Z", { consumed_at: "2026-10-10T12:00:00Z" })]);
    fs.mkdirSync(path.join(home, "rick-inspections"), { recursive: true });
    fs.writeFileSync(
      path.join(home, "rick-inspections", "grades.json"),
      `${JSON.stringify({ grades: [{ pr: 700, grade: "B", pattern: "clean", source: "manual" }] })}\n`,
    );
    const s2 = await runReportCard({ hermesHome: home, vaultDir: vault, gateDir, describe, allowReopen: false });
    assert.equal(s2.graded, 1);
    assert.equal(fs.existsSync(neg), false, "the failed-task negative file must be removed when the PR lands");
    const good = path.join(home, "rick-training-dataset", "good", "pr-700.json");
    assert.ok(fs.existsSync(good), "inspected B work is saved under good/");
    assert.equal(datasetSize(home).good, 1);
    assert.equal(datasetSize(home).negative, 0);
  } finally {
    if (prevLedger === undefined) delete process.env.RICK_ROADMAP_TASKS_PATH;
    else process.env.RICK_ROADMAP_TASKS_PATH = prevLedger;
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(vault, { recursive: true, force: true });
  }
});

test("gateTaskOutcome: STALE alone is failed; STALE then CONSUMED is landed", () => {
  assert.equal(gateTaskOutcome([gate(1, "STALE", "t")]), "failed");
  assert.equal(
    gateTaskOutcome([gate(1, "STALE", "2026-10-10T09:00:00Z"), gate(1, "CONSUMED", "2026-10-10T11:00:00Z", { consumed_at: "2026-10-10T12:00:00Z" })]),
    "landed",
  );
  assert.equal(gateTaskOutcome([gate(1, "STALE", "t"), gate(1, "PENDING", "t2")]), "pending");
});

test("runReportCard on discord-human-gates-shaped fixture (L-041 sample)", async () => {
  const fixtureDir = path.join(here, "fixtures/discord-human-gates-sample");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "rc-dhg-fixture-"));
  const vault = fs.mkdtempSync(path.join(os.tmpdir(), "rc-vault-"));
  const gateDir = path.join(home, "rick-discord-human-gates");
  fs.cpSync(fixtureDir, gateDir, { recursive: true });
  const prevLedger = process.env.RICK_ROADMAP_TASKS_PATH;
  process.env.RICK_ROADMAP_TASKS_PATH = ledgerIn(home);
  try {
    const summary = await runReportCard({
      hermesHome: home,
      vaultDir: vault,
      gateDir,
      describe: (pr) => `## Summary\n\nFixture PR ${pr}.\n`,
      allowReopen: false,
    });
    const size = datasetSize(home);
    assert.equal(summary.graded, 1);
    assert.equal(summary.examples, 3, "one landed + two failed gates in the fixture");
    assert.equal(size.negative, 3, "landed process-only + denied + stale terminal");
    assert.equal(size.good, 0);
  } finally {
    if (prevLedger === undefined) delete process.env.RICK_ROADMAP_TASKS_PATH;
    else process.env.RICK_ROADMAP_TASKS_PATH = prevLedger;
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(vault, { recursive: true, force: true });
  }
});

test("failed-only pass returns examples without new landed cards", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "rc-fail-only-"));
  const vault = fs.mkdtempSync(path.join(os.tmpdir(), "rc-vault-"));
  const gateDir = path.join(home, "gates");
  fs.mkdirSync(gateDir, { recursive: true });
  fs.writeFileSync(path.join(gateDir, "d.json"), `${JSON.stringify(gate(801, "DENIED", "2026-10-10T10:00:00Z"))}\n`);
  const prevLedger = process.env.RICK_ROADMAP_TASKS_PATH;
  process.env.RICK_ROADMAP_TASKS_PATH = ledgerIn(home);
  try {
    const summary = await runReportCard({
      hermesHome: home,
      vaultDir: vault,
      gateDir,
      describe: () => "## Summary\n\nDenied.\n",
      allowReopen: false,
    });
    assert.equal(summary.graded, 0);
    assert.equal(summary.examples, 1);
    assert.equal(summary.refusals, 0);
  } finally {
    if (prevLedger === undefined) delete process.env.RICK_ROADMAP_TASKS_PATH;
    else process.env.RICK_ROADMAP_TASKS_PATH = prevLedger;
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(vault, { recursive: true, force: true });
  }
});
