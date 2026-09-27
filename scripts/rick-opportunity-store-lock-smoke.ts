/**
 * Hermes opportunity store lock + intake preservation regressions.
 * Run: npx tsx scripts/rick-opportunity-store-lock-smoke.ts
 */
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  writeFileSync,
  existsSync,
  readFileSync,
  unlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

async function main() {
  const dir = mkdtempSync(path.join(tmpdir(), "hermes-opp-lock-"));
  mkdirSync(path.join(dir, ".hermes", "memory"), { recursive: true });
  const prevCwd = process.cwd();
  process.chdir(dir);

  let failed = 0;
  async function check(name: string, fn: () => void | Promise<void>) {
    try {
      await fn();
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
    const lockUrl = pathToFileURL(
      path.join(prevCwd, "src/lib/rick-opportunity/opportunity-json-lock.ts"),
    ).href;

    const store = await import(storeUrl);
    const lock = await import(lockUrl);

    await check("same-process concurrent saves do not deadlock/timeout", async () => {
      const { randomBytes } = await import("node:crypto");
      const a = store.createOpportunityProject({
        seedQuestion: "concurrent A unique seed",
        lane: "apps",
      });
      a.id = `op_conc_a_${randomBytes(4).toString("hex")}`;
      a.intake = {
        mode: "manual_form",
        title: "A",
        priority: "normal",
        submittedAt: new Date().toISOString(),
        submittedBy: "michael",
      };
      const b = store.createOpportunityProject({
        seedQuestion: "concurrent B unique seed",
        lane: "video",
      });
      b.id = `op_conc_b_${randomBytes(4).toString("hex")}`;
      b.intake = {
        mode: "manual_form",
        title: "B",
        priority: "low",
        submittedAt: new Date().toISOString(),
        submittedBy: "michael",
      };

      const started = Date.now();
      const [sa, sb] = await Promise.all([
        store.saveOpportunityProject(a),
        store.saveOpportunityProject(b),
      ]);
      const elapsed = Date.now() - started;
      assert.ok(elapsed < 5000, `concurrent saves took too long: ${elapsed}ms`);
      assert.equal(sa.id, a.id);
      assert.equal(sb.id, b.id);
      assert.equal(sa.intake?.title, "A");
      assert.equal(sb.intake?.title, "B");

      const listed = await store.listOpportunityProjects();
      const foundA = listed.find((p: { id?: string }) => p.id === a.id);
      const foundB = listed.find((p: { id?: string }) => p.id === b.id);
      assert.ok(foundA, "project A must exist");
      assert.ok(foundB, "project B must exist");
      assert.equal(foundA.intake?.title, "A");
      assert.equal(foundB.intake?.title, "B");

      const raw = readFileSync(store.getOpportunityStorePath(), "utf8");
      const parsed = JSON.parse(raw);
      assert.ok(Array.isArray(parsed.projects));
      assert.ok(parsed.projects.some((p: { id: string }) => p.id === a.id));
      assert.ok(parsed.projects.some((p: { id: string }) => p.id === b.id));
      assert.equal(store.opportunityStoreLockExists(), false);
    });

    await check("intake preserved when rewriter omits intake", async () => {
      const base = store.createOpportunityProject({
        seedQuestion: "preserve intake on rewrite",
        lane: "other",
      });
      base.intake = {
        mode: "manual_form",
        title: "Keep",
        notes: "meta",
        priority: "high",
        submittedAt: new Date().toISOString(),
        submittedBy: "michael",
      };
      const saved = await store.saveOpportunityProject(base);
      const stripped: Record<string, unknown> = { ...saved, stage: "collect" };
      delete stripped.intake;
      const after = await store.saveOpportunityProject(stripped as typeof saved);
      assert.equal(after.intake?.notes, "meta");
      assert.equal(after.stage, "collect");
      assert.equal(store.opportunityStoreLockExists(), false);
    });

    await check("lock released after thrown operation", async () => {
      const lockPath = store.getOpportunityStoreLockPath();
      await assert.rejects(
        async () =>
          lock.withOpportunityJsonLockAsync(
            store.getOpportunityStorePath(),
            async () => {
              throw new Error("forced-fail");
            },
          ),
        /forced-fail/,
      );
      assert.equal(existsSync(lockPath), false);
    });

    await check("stale/orphan lock does not permanently brick writes", async () => {
      const lockPath = store.getOpportunityStoreLockPath();
      writeFileSync(
        lockPath,
        `${JSON.stringify({
          pid: 999999001,
          acquiredAt: new Date(Date.now() - 120_000).toISOString(),
          owner: "hermes",
        })}\n`,
        "utf8",
      );
      const recovered = lock.tryRecoverStaleOpportunityJsonLock(lockPath);
      assert.equal(recovered, true);
      assert.equal(existsSync(lockPath), false);

      const p = store.createOpportunityProject({
        seedQuestion: "after stale lock recovery",
      });
      const saved = await store.saveOpportunityProject(p);
      assert.ok(saved.id.startsWith("op_"));
      assert.equal(store.opportunityStoreLockExists(), false);
    });

    await check("empty stale lock recovered; live lock not stolen", async () => {
      const lockPath = store.getOpportunityStoreLockPath();
      writeFileSync(lockPath, "", "utf8");
      const emptyRecovered = lock.tryRecoverStaleOpportunityJsonLock(lockPath, {
        staleMs: 0,
      });
      assert.equal(emptyRecovered, true);

      writeFileSync(
        lockPath,
        `${JSON.stringify({
          pid: process.pid,
          acquiredAt: new Date().toISOString(),
          owner: "hermes",
        })}\n`,
        "utf8",
      );
      const stolen = lock.tryRecoverStaleOpportunityJsonLock(lockPath, {
        staleMs: 0,
      });
      assert.equal(stolen, false, "live lock must not be stolen");
      assert.equal(existsSync(lockPath), true);
      unlinkSync(lockPath);
    });

    console.log(`# tests 5`);
    console.log(`# pass ${5 - failed}`);
    console.log(`# fail ${failed}`);
    if (failed) {
      process.exitCode = 1;
    } else {
      console.log("HERMES_STORE_LOCK_SMOKE=PASS");
    }
  } finally {
    process.chdir(prevCwd);
    rmSync(dir, { recursive: true, force: true });
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
