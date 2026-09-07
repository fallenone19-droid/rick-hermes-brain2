/**
 * Verification persistence + crash recovery.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { SoftwareVerificationRun, VerificationWorkflow } from "./types";

const DIR = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "software-verification",
);

type Store = {
  version: 1;
  runs: SoftwareVerificationRun[];
  workflows: VerificationWorkflow[];
  processedKeys: string[];
  codeHashes: Record<string, string>; // projectId -> last verified hash
};

function storePath() {
  return path.join(DIR, "store.json");
}

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(storePath(), "utf8");
    const p = JSON.parse(raw) as Store;
    return {
      version: 1,
      runs: p.runs ?? [],
      workflows: p.workflows ?? [],
      processedKeys: p.processedKeys ?? [],
      codeHashes: p.codeHashes ?? {},
    };
  } catch {
    return {
      version: 1,
      runs: [],
      workflows: [],
      processedKeys: [],
      codeHashes: {},
    };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(DIR, { recursive: true });
  await fs.writeFile(storePath(), `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export { newVerificationId } from "./ids";

export async function saveRun(
  run: SoftwareVerificationRun,
): Promise<SoftwareVerificationRun> {
  const store = await load();
  const i = store.runs.findIndex((r) => r.id === run.id);
  if (i >= 0) store.runs[i] = run;
  else store.runs.push(run);
  await save(store);
  return run;
}

export async function getRun(
  id: string,
): Promise<SoftwareVerificationRun | null> {
  return (await load()).runs.find((r) => r.id === id) ?? null;
}

export async function listRuns(
  projectId?: string,
): Promise<SoftwareVerificationRun[]> {
  return (await load()).runs.filter((r) =>
    projectId ? r.projectId === projectId : true,
  );
}

export async function latestRunForProject(
  projectId: string,
): Promise<SoftwareVerificationRun | null> {
  const runs = await listRuns(projectId);
  return (
    runs.sort((a, b) =>
      (b.completedAt ?? b.startedAt ?? "").localeCompare(
        a.completedAt ?? a.startedAt ?? "",
      ),
    )[0] ?? null
  );
}

export async function saveWorkflows(
  workflows: VerificationWorkflow[],
): Promise<void> {
  const store = await load();
  for (const w of workflows) {
    const i = store.workflows.findIndex((x) => x.id === w.id);
    if (i >= 0) store.workflows[i] = w;
    else store.workflows.push(w);
  }
  await save(store);
}

export async function listWorkflows(
  projectId: string,
): Promise<VerificationWorkflow[]> {
  return (await load()).workflows.filter((w) => w.projectId === projectId);
}

export async function wasProcessed(key: string): Promise<boolean> {
  return (await load()).processedKeys.includes(key);
}

export async function markProcessed(key: string): Promise<void> {
  const store = await load();
  if (!store.processedKeys.includes(key)) {
    store.processedKeys.push(key);
    await save(store);
  }
}

export async function setVerifiedHash(
  projectId: string,
  hash: string,
): Promise<void> {
  const store = await load();
  store.codeHashes[projectId] = hash;
  await save(store);
}

export async function getVerifiedHash(
  projectId: string,
): Promise<string | null> {
  return (await load()).codeHashes[projectId] ?? null;
}

export async function recoverOrphanedVerificationRuns(): Promise<{
  recovered: number;
}> {
  const store = await load();
  let recovered = 0;
  for (const r of store.runs) {
    if (
      ["STARTING_APP", "RUNNING", "VERIFYING", "REPAIRING"].includes(r.status)
    ) {
      r.status = "FAILED";
      r.finalResult = "SOFTWARE_NOT_VERIFIED";
      r.blockers.push("ORPHAN_RECOVERED — incomplete verification after restart");
      r.completedAt = new Date().toISOString();
      recovered += 1;
    }
  }
  await save(store);
  return { recovered };
}

export async function __resetVerificationStore(): Promise<void> {
  await save({
    version: 1,
    runs: [],
    workflows: [],
    processedKeys: [],
    codeHashes: {},
  });
}
