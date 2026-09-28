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
      const hostId = lock.currentLockHostId();
      writeFileSync(
        lockPath,
        `${JSON.stringify({
          lockId: "lk_stale_hermes",
          pid: 999999001,
          hostId,
          platform: process.platform,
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

      const hostId = lock.currentLockHostId();
      writeFileSync(
        lockPath,
        `${JSON.stringify({
          lockId: "lk_live_hermes",
          pid: process.pid,
          hostId,
          platform: process.platform,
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

    await check("LOCK_STALE_RECOVERY_REPLACEMENT_SAFE", async () => {
      const storePath = store.getOpportunityStorePath();
      const lockPath = store.getOpportunityStoreLockPath();
      const hostId = lock.currentLockHostId();
      const staleId = "lk_stale_S";
      writeFileSync(
        lockPath,
        `${JSON.stringify({
          lockId: staleId,
          pid: 999999002,
          hostId,
          platform: process.platform,
          acquiredAt: new Date(Date.now() - 120_000).toISOString(),
          owner: "hermes",
        })}\n`,
      );
      assert.equal(lock.tryRecoverStaleOpportunityJsonLock(lockPath), true);
      const live = lock.tryAcquireOpportunityJsonLock(storePath, "hermes");
      assert.ok(live);
      assert.notEqual(live.lockId, staleId);
      assert.equal(
        lock.tryRecoverStaleOpportunityJsonLock(lockPath, { staleMs: 0 }),
        false,
      );
      assert.equal(lock.readLockPayload(lockPath).payload.lockId, live.lockId);
      assert.equal(
        lock.releaseOwnedOpportunityJsonLock(lockPath, staleId, null),
        false,
      );
      assert.equal(lock.readLockPayload(lockPath).payload.lockId, live.lockId);
      lock.releaseOwnedOpportunityJsonLock(lockPath, live.lockId, live.fd);
    });

    await check("LOCK_RELEASE_OWNERSHIP_SAFE", () => {
      const lockPath = store.getOpportunityStoreLockPath();
      const hostId = lock.currentLockHostId();
      writeFileSync(
        lockPath,
        `${JSON.stringify({
          lockId: "lk_A",
          pid: process.pid,
          hostId,
          platform: process.platform,
          acquiredAt: new Date().toISOString(),
          owner: "hermes",
        })}\n`,
      );
      writeFileSync(
        lockPath,
        `${JSON.stringify({
          lockId: "lk_B",
          pid: process.pid,
          hostId,
          platform: process.platform,
          acquiredAt: new Date().toISOString(),
          owner: "hermes",
        })}\n`,
      );
      assert.equal(
        lock.releaseOwnedOpportunityJsonLock(lockPath, "lk_A", null),
        false,
      );
      assert.equal(lock.readLockPayload(lockPath).payload.lockId, "lk_B");
      assert.equal(
        lock.releaseOwnedOpportunityJsonLock(lockPath, "lk_B", null),
        true,
      );
      assert.equal(existsSync(lockPath), false);
    });

    await check("LOCK_PAYLOAD_WRITE_FAILURE_CLEANUP", () => {
      const storePath = store.getOpportunityStorePath();
      const lockPath = store.getOpportunityStoreLockPath();
      assert.throws(
        () =>
          lock.__acquireWithPayloadWriteHookForTests(
            storePath,
            "hermes",
            () => {
              throw new Error("simulated payload write failure");
            },
          ),
        /simulated payload write failure/,
      );
      assert.equal(existsSync(lockPath), false);
      const next = lock.tryAcquireOpportunityJsonLock(storePath, "hermes");
      assert.ok(next);
      lock.releaseOwnedOpportunityJsonLock(lockPath, next.lockId, next.fd);
      assert.equal(existsSync(lockPath), false);
      assert.equal(lock.LOCK_PID_NAMESPACE_STATUS, "SAME_HOST_AND_PLATFORM_REQUIRED");
    });


    await check("RECOVERY_LEASE_CRASH_RECOVERY does not brick writes", async () => {
      const storePath = store.getOpportunityStorePath();
      const lockPath = store.getOpportunityStoreLockPath();
      const leasePath = lock.opportunityJsonRecoveryLeasePath(storePath);
      const hostId = lock.currentLockHostId();
      lock.__plantRecoveryLeaseForTests(storePath, {
        recoveryLeaseId: "rl_orphan_hermes",
        pid: 999999050,
        hostId,
        platform: process.platform,
        acquiredAt: new Date(Date.now() - 120_000).toISOString(),
        owner: "hermes",
      });
      writeFileSync(
        lockPath,
        `${JSON.stringify({
          lockId: "lk_stale_with_orphan_lease",
          pid: 999999051,
          hostId,
          platform: process.platform,
          acquiredAt: new Date(Date.now() - 120_000).toISOString(),
          owner: "hermes",
        })}\n`,
      );
      assert.equal(lock.tryRecoverStaleOpportunityJsonLock(lockPath), true);
      assert.equal(existsSync(lockPath), false);
      assert.equal(existsSync(leasePath), false);
      const p = store.createOpportunityProject({
        seedQuestion: "after orphan recovery lease",
      });
      const saved = await store.saveOpportunityProject(p);
      assert.ok(saved.id.startsWith("op_"));
    });

    await check("RECOVERY_LEASE_LIVE_NOT_STOLEN", () => {
      const storePath = store.getOpportunityStorePath();
      const leasePath = lock.opportunityJsonRecoveryLeasePath(storePath);
      const live = lock.__acquireRecoveryLeaseForTests(storePath, "hermes");
      assert.ok(live);
      assert.equal(lock.tryReclaimStaleRecoveryLease(storePath, { staleMs: 0 }), false);
      assert.equal(
        lock.readRecoveryLeasePayload(leasePath).payload.recoveryLeaseId,
        live.recoveryLeaseId,
      );
      lock.releaseOwnedRecoveryLease(leasePath, live.recoveryLeaseId, live.fd);
    });

    await check("LOCK_STALE_RECOVERY_OVERLAP_SAFE", () => {
      const storePath = store.getOpportunityStorePath();
      const lockPath = store.getOpportunityStoreLockPath();
      const hostId = lock.currentLockHostId();
      const staleId = "lk_overlap_S";
      writeFileSync(
        lockPath,
        `${JSON.stringify({
          lockId: staleId,
          pid: 999999052,
          hostId,
          platform: process.platform,
          acquiredAt: new Date(Date.now() - 120_000).toISOString(),
          owner: "hermes",
        })}\n`,
      );
      let liveId: string | null = null;
      let liveFd: number | null = null;
      try {
        lock.__setRecoveryTestHooksForTests({
          afterStaleObserveBeforeLease: () => {
            lock.__clearRecoveryTestHooksForTests();
            assert.equal(lock.tryRecoverStaleOpportunityJsonLock(lockPath), true);
            const live = lock.tryAcquireOpportunityJsonLock(storePath, "hermes");
            assert.ok(live);
            liveId = live.lockId;
            liveFd = live.fd;
          },
        });
        assert.equal(lock.tryRecoverStaleOpportunityJsonLock(lockPath), false);
        assert.equal(lock.readLockPayload(lockPath).payload.lockId, liveId);
      } finally {
        lock.__clearRecoveryTestHooksForTests();
        if (liveId) {
          lock.releaseOwnedOpportunityJsonLock(lockPath, liveId, liveFd);
        }
      }
    });

    await check("FOREIGN_PLATFORM_LOCK_NOT_RECLAIMED", () => {
      const lockPath = store.getOpportunityStoreLockPath();
      const foreign = process.platform === "linux" ? "win32" : "linux";
      writeFileSync(
        lockPath,
        `${JSON.stringify({
          lockId: "lk_foreign_plat",
          pid: 999999053,
          hostId: lock.currentLockHostId(),
          platform: foreign,
          acquiredAt: new Date(Date.now() - 120_000).toISOString(),
          owner: "hermes",
        })}\n`,
      );
      lock.__resetAliveProbeCountForTests();
      assert.equal(
        lock.tryRecoverStaleOpportunityJsonLock(lockPath, { staleMs: 0 }),
        false,
      );
      assert.equal(lock.__aliveProbeCountForTests(), 0);
      assert.equal(existsSync(lockPath), true);
      unlinkSync(lockPath);
      assert.equal(
        lock.LOCK_PID_NAMESPACE_STATUS,
        "SAME_HOST_AND_PLATFORM_REQUIRED",
      );
    });


    await check("RECOVERY_LEASE_REPLACEMENT_OVERLAP_SAFE", async () => {
      const storePath = store.getOpportunityStorePath();
      const leaseDir = lock.opportunityJsonRecoveryLeasePath(storePath);
      const hostId = lock.currentLockHostId();
      lock.__plantRecoveryLeaseForTests(storePath, {
        recoveryLeaseId: "rl_stale_S",
        pid: 999999080,
        hostId,
        platform: process.platform,
        acquiredAt: new Date(Date.now() - 120_000).toISOString(),
        owner: "hermes",
      });
      let liveId: string | null = null;
      try {
        lock.__setRecoveryTestHooksForTests({
          beforeRecoveryLeaseOwnershipTransition: () => {
            lock.__clearRecoveryTestHooksForTests();
            assert.equal(lock.tryReclaimStaleRecoveryLease(storePath), true);
            const live = lock.__acquireRecoveryLeaseForTests(storePath, "hermes");
            assert.ok(live);
            liveId = live.recoveryLeaseId;
          },
        });
        assert.equal(lock.tryReclaimStaleRecoveryLease(storePath), false);
        assert.ok(liveId);
        assert.equal(
          lock.readRecoveryLeasePayload(leaseDir).payload.recoveryLeaseId,
          liveId,
        );
      } finally {
        lock.__clearRecoveryTestHooksForTests();
        if (liveId) {
          lock.releaseOwnedRecoveryLease(leaseDir, liveId, null);
        }
      }
      assert.equal(lock.RECOVERY_LEASE_MAX_CONCURRENT_HOLDERS, 1);
    });

    const total = passed + failed;
    console.log(`# tests ${total}`);
    console.log(`# pass ${passed}`);
    console.log(`# fail ${failed}`);
    if (failed) {
      process.exitCode = 1;
    } else {
      console.log("HERMES_STORE_LOCK_SMOKE=PASS");
      console.log("HERMES_SAME_PROCESS_CONCURRENCY=PASS");
      console.log("LOCK_STALE_RECOVERY_REPLACEMENT_SAFE=PASS");
      console.log("LOCK_RELEASE_OWNERSHIP_SAFE=PASS");
      console.log("LOCK_PAYLOAD_WRITE_FAILURE_CLEANUP=PASS");
      console.log(`LOCK_PID_NAMESPACE_STATUS=${lock.LOCK_PID_NAMESPACE_STATUS}`);
      console.log("RECOVERY_LEASE_CRASH_RECOVERY=PASS");
      console.log("RECOVERY_LEASE_LIVE_NOT_STOLEN=PASS");
      console.log("RECOVERY_LEASE_REPLACEMENT_OVERLAP_SAFE=PASS");
      console.log("RECOVERY_LEASE_MAX_CONCURRENT_HOLDERS=1");
      console.log("LOCK_STALE_RECOVERY_OVERLAP_SAFE=PASS");
      console.log("FOREIGN_PLATFORM_LOCK_NOT_RECLAIMED=PASS");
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
