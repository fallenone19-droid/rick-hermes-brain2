/**
 * Stage 1 books persistence — canonical under .hermes/memory/books/
 */
import fs from "node:fs/promises";
import path from "node:path";
import type {
  BookConcept,
  BookConceptDecision,
  BookMarketRun,
  SelectedBookConcept,
} from "./contracts";

const ROOT = path.join(process.cwd(), ".hermes", "memory", "books");
const STORE = path.join(ROOT, "store.json");

type Store = {
  version: 1;
  runs: BookMarketRun[];
  concepts: BookConcept[];
  decisions: BookConceptDecision[];
  selected: SelectedBookConcept | null;
};

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE, "utf8");
    const parsed = JSON.parse(raw) as Store;
    return {
      version: 1,
      runs: parsed.runs ?? [],
      concepts: parsed.concepts ?? [],
      decisions: parsed.decisions ?? [],
      selected: parsed.selected ?? null,
    };
  } catch {
    return { version: 1, runs: [], concepts: [], decisions: [], selected: null };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(ROOT, { recursive: true });
  await fs.mkdir(path.join(ROOT, "market-runs"), { recursive: true });
  await fs.mkdir(path.join(ROOT, "concepts"), { recursive: true });
  await fs.mkdir(path.join(ROOT, "decisions"), { recursive: true });
  await fs.writeFile(STORE, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export async function saveMarketRun(run: BookMarketRun): Promise<BookMarketRun> {
  const store = await load();
  store.runs = [run, ...store.runs.filter((r) => r.id !== run.id)].slice(0, 50);
  await save(store);
  await fs.writeFile(
    path.join(ROOT, "market-runs", `${run.id}.json`),
    `${JSON.stringify(run, null, 2)}\n`,
    "utf8",
  );
  return run;
}

export async function listMarketRuns(limit = 20): Promise<BookMarketRun[]> {
  return (await load()).runs.slice(0, limit);
}

export async function getLatestMarketRun(): Promise<BookMarketRun | null> {
  return (await load()).runs[0] ?? null;
}

export async function saveConcept(concept: BookConcept): Promise<BookConcept> {
  const store = await load();
  const idx = store.concepts.findIndex((c) => c.id === concept.id);
  if (idx >= 0) store.concepts[idx] = concept;
  else store.concepts.unshift(concept);
  await save(store);
  await fs.writeFile(
    path.join(ROOT, "concepts", `${concept.id}_v${concept.version}.json`),
    `${JSON.stringify(concept, null, 2)}\n`,
    "utf8",
  );
  return concept;
}

export async function saveConcepts(concepts: BookConcept[]): Promise<void> {
  for (const c of concepts) await saveConcept(c);
}

export async function listConcepts(filter?: {
  status?: string;
  excludeRejected?: boolean;
}): Promise<BookConcept[]> {
  let all = (await load()).concepts;
  if (filter?.excludeRejected) {
    all = all.filter((c) => c.status !== "REJECTED");
  }
  if (filter?.status) {
    all = all.filter((c) => c.status === filter.status);
  }
  return all;
}

export async function getConcept(id: string): Promise<BookConcept | null> {
  return (await load()).concepts.find((c) => c.id === id) ?? null;
}

export async function listConceptVersions(
  conceptId: string,
): Promise<BookConcept[]> {
  const all = (await load()).concepts.filter(
    (c) => c.id === conceptId || c.parentConceptId === conceptId,
  );
  return all.sort((a, b) => a.version - b.version);
}

export async function saveDecision(
  d: BookConceptDecision,
): Promise<BookConceptDecision> {
  const store = await load();
  store.decisions.unshift(d);
  await save(store);
  await fs.writeFile(
    path.join(ROOT, "decisions", `${d.id}.json`),
    `${JSON.stringify(d, null, 2)}\n`,
    "utf8",
  );
  return d;
}

export async function listDecisions(
  conceptId?: string,
): Promise<BookConceptDecision[]> {
  const all = (await load()).decisions;
  return conceptId ? all.filter((d) => d.conceptId === conceptId) : all;
}

export async function setSelected(
  selected: SelectedBookConcept | null,
): Promise<void> {
  const store = await load();
  store.selected = selected;
  await save(store);
}

export async function getSelected(): Promise<SelectedBookConcept | null> {
  return (await load()).selected;
}

export async function wasRejectedWithoutNewEvidence(
  hookKey: string,
): Promise<boolean> {
  const decisions = await listDecisions();
  return decisions.some(
    (d) =>
      d.decision === "REJECTED" &&
      (d.reason.includes(hookKey) || d.userFeedback?.includes(hookKey)),
  );
}

export async function __resetBooksStage1Store(): Promise<void> {
  await fs.mkdir(ROOT, { recursive: true });
  await save({ version: 1, runs: [], concepts: [], decisions: [], selected: null });
}
