import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import test from "node:test";
import { defaultTimeoutMs, describeCall, execFileSync, ExternalCallTimeout, fetchWithTimeout, isExternalTimeout, spawnSync } from "./external-call";

test("default limits by command", () => {
  assert.equal(defaultTimeoutMs("git", ["fetch", "origin", "main"]), 90_000);
  assert.equal(defaultTimeoutMs("git", ["-C", "/x", "-c", "a=b", "push", "origin"]), 90_000);
  assert.equal(defaultTimeoutMs("git", ["rebase", "origin/main"]), 60_000);
  assert.equal(defaultTimeoutMs("git", ["rev-parse", "HEAD"]), 30_000);
  assert.equal(defaultTimeoutMs("/home/omni/.local/bin/origin", ["pr", "view", "1"]), 60_000);
  assert.equal(defaultTimeoutMs("/home/omni/.local/bin/origin", ["pr", "merge", "1"]), 120_000);
  assert.equal(describeCall("/usr/bin/git", ["-C", "/x", "fetch", "origin"]), "git fetch");
  assert.equal(describeCall("/home/omni/.local/bin/origin", ["pr", "merge", "5"]), "origin pr merge");
});

test("a call that finishes is unchanged", () => {
  assert.equal(execFileSync("echo", ["hello"], { encoding: "utf8" }).trim(), "hello");
  const r = spawnSync("sh", ["-c", "echo out; echo err 1>&2; exit 3"], { encoding: "utf8" });
  assert.equal(r.status, 3);
  assert.match(String(r.stdout), /out/);
  assert.match(String(r.stderr), /err/);
  assert.throws(() => execFileSync("sh", ["-c", "exit 2"], { encoding: "utf8" }), (e: { status?: number }) => e.status === 2);
});

test("a hung command is stopped at its limit with a plain error", () => {
  const started = Date.now();
  assert.throws(
    () => execFileSync("sleep", ["30"], { encoding: "utf8", timeout: 1000 }),
    (e: unknown) => isExternalTimeout(e) && /sleep 30 timed out after 1s/.test((e as Error).message),
  );
  assert.ok(Date.now() - started < 9000, `took ${Date.now() - started}ms`);
});

test("spawnSync reports a timeout without throwing", () => {
  const started = Date.now();
  const r = spawnSync("sleep", ["30"], { encoding: "utf8", timeout: 1000 }) as { status: number | null; timedOut?: boolean; stderr: string };
  assert.equal(r.timedOut, true);
  assert.equal(r.status, null);
  assert.match(r.stderr, /timed out after 1s/);
  assert.ok(Date.now() - started < 9000);
});

test("the whole process group is killed: a grandchild holding the pipe cannot hang the call", () => {
  const started = Date.now();
  // the shell leaves a background child that keeps stdout open, like git-remote-https
  assert.throws(() => execFileSync("sh", ["-c", "sleep 30 & wait"], { encoding: "utf8", timeout: 1000 }), (e: unknown) => isExternalTimeout(e));
  assert.ok(Date.now() - started < 9000, `took ${Date.now() - started}ms`);
});

test("fetchWithTimeout aborts a stalled server with a plain error and does not hang", async () => {
  const server = http.createServer(() => {
    /* never answers */
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  const started = Date.now();
  await assert.rejects(
    () => fetchWithTimeout(`http://127.0.0.1:${port}/`, {}, 300, "test server"),
    (e: unknown) => e instanceof ExternalCallTimeout && /test server timed out after 1s/.test((e as Error).message),
  );
  assert.ok(Date.now() - started < 3000);
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  const ok = http.createServer((_req, res) => res.end("ok"));
  await new Promise<void>((resolve) => ok.listen(0, "127.0.0.1", resolve));
  const res = await fetchWithTimeout(`http://127.0.0.1:${(ok.address() as { port: number }).port}/`, {}, 2000);
  assert.equal(await res.text(), "ok");
  await new Promise((resolve) => ok.close(resolve));
  void spawn;
});

test("the doctor and the land path no longer use unbounded child_process calls", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const files = [
    "scripts/rick-loop-doctor.mts",
    "src/lib/rick-discord-human-gate/approved-resume-merge.ts",
    "src/lib/rick-discord-human-gate/dispatch-fresh-revalidate.ts",
    "src/lib/rick-discord-human-gate/freeze-gates.ts",
    "src/lib/rick-discord-human-gate/gate-ref-transport.ts",
    "src/lib/rick-discord-human-gate/origin-bin.ts",
    "src/lib/rick-discord-human-gate/patch-id.ts",
    "src/lib/rick-discord-human-gate/post-freeze-git-wall.ts",
    "src/lib/rick-discord-human-gate/rebase-carry.ts",
    "src/lib/rick-discord-human-gate/remote-revalidate.ts",
    "src/lib/rick-discord-human-gate/stale-base-reconciliation.ts",
    "src/lib/rick-worker-orchestrator/overnight.ts",
    "src/lib/rick-worker-orchestrator/resolve-node-runtime.ts",
  ];
  for (const rel of files) {
    const text = fs.readFileSync(path.join(process.cwd(), rel), "utf8");
    assert.doesNotMatch(text, /import\s*\{[^}]*\b(execFileSync|spawnSync|execSync)\b[^}]*\}\s*from\s*"node:child_process"/, `${rel} imports an unbounded child_process call`);
  }
  for (const rel of ["src/lib/rick-worker-orchestrator/adapters/cursor-cloud-worker-adapter.ts", "src/lib/rick-discord-human-gate/live-discord-adapter.ts", "src/lib/rick-development-supervisor/linear-live-client.ts"]) {
    assert.match(fs.readFileSync(path.join(process.cwd(), rel), "utf8"), /fetchWithTimeout/, `${rel} should use fetchWithTimeout`);
  }
});
