/**
 * Hermes intake metadata preservation (Item #7 scope — no custom lock).
 * Run: npx tsx scripts/rick-opportunity-intake-preserve-smoke.ts
 */
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  readFileSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

async function main() {
  const dir = mkdtempSync(path.join(tmpdir(), "hermes-intake-preserve-"));
  mkdirSync(path.join(dir, ".hermes", "memory"), { recursive: true });
  const prevCwd = process.cwd();
  process.chdir(dir);

  let failed = 0;
  let passed = 0;
  async function check(name: string, fn: () => void | Promise<void>) {
    try {
      await fn();
      passed += 1;
      console.log(`ok - ${name}`);
    } catch (e) {
      failed += 1;
      console.error(`not ok - ${name}`);
      console.error(e);
    }
  }

  try {
    const storeUrl = pathToFileURL(
      path.join(prevCwd, "src/lib/rick-opportunity/store.ts"),
    ).href;
    const store = await import(storeUrl);

    await check("HERMES_INTAKE_METADATA_PRESERVE", async () => {
      const created = await store.saveOpportunityProject(
        store.createOpportunityProject({
          seedQuestion: "preserve intake across hermes rewrite",
          lane: "apps",
        }),
      );
      const withIntake = await store.saveOpportunityProject({
        ...created,
        intake: {
          mode: "manual_form",
          title: "Keep Title",
          source: "form",
          notes: "keep-notes",
          category: "apps",
          priority: "normal",
          submittedAt: new Date().toISOString(),
        },
      });
      assert.equal(withIntake.intake?.title, "Keep Title");

      // Rewriter omits intake — must be preserved from previous record.
      const rewritten = await store.saveOpportunityProject({
        id: withIntake.id,
        stage: "rank",
        seedQuestion: withIntake.seedQuestion,
        lane: withIntake.lane,
        createdAt: withIntake.createdAt,
        updatedAt: withIntake.updatedAt,
        researchStatus: "RESEARCH_READY",
      });
      assert.ok(rewritten.intake, "intake must survive omit");
      assert.equal(rewritten.intake?.title, "Keep Title");
      assert.equal(rewritten.intake?.notes, "keep-notes");
      assert.equal(rewritten.intake?.mode, "manual_form");

      const diskPath = store.getOpportunityStorePath();
      assert.equal(existsSync(diskPath), true);
      const disk = JSON.parse(readFileSync(diskPath, "utf8"));
      const row = disk.projects.find((p: { id: string }) => p.id === withIntake.id);
      assert.equal(row.intake.title, "Keep Title");

      // No lock files created by this PR's store path.
      assert.equal(existsSync(`${diskPath}.lock`), false);
      assert.equal(existsSync(`${diskPath}.lock.recovering`), false);
    });

    await check("CUSTOM_LOCK_MODULE_ABSENT", async () => {
      assert.equal(
        existsSync(
          path.join(prevCwd, "src/lib/rick-opportunity/opportunity-json-lock.ts"),
        ),
        false,
      );
      assert.equal(
        existsSync(path.join(prevCwd, "control-center/lib/opportunity-json-lock.js")),
        false,
      );
    });
  } finally {
    process.chdir(prevCwd);
    rmSync(dir, { recursive: true, force: true });
  }

  console.log(`# tests ${passed + failed}`);
  console.log(`# pass ${passed}`);
  console.log(`# fail ${failed}`);
  console.log(
    failed === 0
      ? "HERMES_INTAKE_METADATA_PRESERVE=PASS"
      : "HERMES_INTAKE_METADATA_PRESERVE=FAIL",
  );
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
