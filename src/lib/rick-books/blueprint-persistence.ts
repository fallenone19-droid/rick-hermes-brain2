/**
 * Stage 2 persistence — interviews / blueprints / decisions under .hermes/memory/books/
 */
import fs from "node:fs/promises";
import path from "node:path";
import type {
  AuthorDecision,
  AuthorInterview,
  BookBlueprint,
  BlueprintDecision,
} from "./stage2-contracts";

const ROOT = path.join(process.cwd(), ".hermes", "memory", "books");
const STORE = path.join(ROOT, "stage2-store.json");

type Store = {
  version: 1;
  interviews: AuthorInterview[];
  blueprints: BookBlueprint[];
  decisions: AuthorDecision[];
  blueprintDecisions: BlueprintDecision[];
};

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE, "utf8");
    const parsed = JSON.parse(raw) as Store;
    return {
      version: 1,
      interviews: parsed.interviews ?? [],
      blueprints: parsed.blueprints ?? [],
      decisions: parsed.decisions ?? [],
      blueprintDecisions: parsed.blueprintDecisions ?? [],
    };
  } catch {
    return {
      version: 1,
      interviews: [],
      blueprints: [],
      decisions: [],
      blueprintDecisions: [],
    };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(ROOT, { recursive: true });
  await fs.mkdir(path.join(ROOT, "interviews"), { recursive: true });
  await fs.mkdir(path.join(ROOT, "blueprints"), { recursive: true });
  await fs.mkdir(path.join(ROOT, "decisions"), { recursive: true });
  await fs.writeFile(STORE, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export async function saveInterview(
  interview: AuthorInterview,
): Promise<AuthorInterview> {
  const store = await load();
  const idx = store.interviews.findIndex((i) => i.id === interview.id);
  if (idx >= 0) store.interviews[idx] = interview;
  else store.interviews.unshift(interview);
  await save(store);
  await fs.writeFile(
    path.join(ROOT, "interviews", `${interview.id}_v${interview.version}.json`),
    `${JSON.stringify(interview, null, 2)}\n`,
    "utf8",
  );
  return interview;
}

export async function getInterview(
  id: string,
): Promise<AuthorInterview | null> {
  return (await load()).interviews.find((i) => i.id === id) ?? null;
}

export async function getInterviewByConcept(
  conceptId: string,
): Promise<AuthorInterview | null> {
  return (
    (await load()).interviews.find((i) => i.bookConceptId === conceptId) ?? null
  );
}

export async function listInterviews(): Promise<AuthorInterview[]> {
  return (await load()).interviews;
}

export async function saveBlueprint(
  bp: BookBlueprint,
): Promise<BookBlueprint> {
  const store = await load();
  store.blueprints = [
    bp,
    ...store.blueprints.filter((b) => !(b.id === bp.id && b.version === bp.version)),
  ].slice(0, 100);
  await save(store);
  await fs.writeFile(
    path.join(ROOT, "blueprints", `${bp.id}_v${bp.version}.json`),
    `${JSON.stringify(bp, null, 2)}\n`,
    "utf8",
  );
  return bp;
}

export async function getBlueprint(
  id: string,
  version?: number,
): Promise<BookBlueprint | null> {
  const all = (await load()).blueprints.filter((b) => b.id === id);
  if (!all.length) return null;
  if (version != null) return all.find((b) => b.version === version) ?? null;
  return all.sort((a, b) => b.version - a.version)[0];
}

export async function listBlueprints(): Promise<BookBlueprint[]> {
  const all = (await load()).blueprints;
  // latest version per id
  const map = new Map<string, BookBlueprint>();
  for (const b of all) {
    const cur = map.get(b.id);
    if (!cur || b.version > cur.version) map.set(b.id, b);
  }
  return [...map.values()];
}

export async function listBlueprintVersions(
  id: string,
): Promise<BookBlueprint[]> {
  return (await load()).blueprints
    .filter((b) => b.id === id)
    .sort((a, b) => a.version - b.version);
}

export async function saveAuthorDecision(
  d: AuthorDecision,
): Promise<AuthorDecision> {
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

export async function listAuthorDecisions(
  conceptId?: string,
): Promise<AuthorDecision[]> {
  const all = (await load()).decisions;
  return conceptId ? all.filter((d) => d.bookConceptId === conceptId) : all;
}

export async function saveBlueprintDecision(
  d: BlueprintDecision,
): Promise<BlueprintDecision> {
  const store = await load();
  store.blueprintDecisions.unshift(d);
  await save(store);
  return d;
}

export async function __resetBooksStage2Store(): Promise<void> {
  await fs.mkdir(ROOT, { recursive: true });
  await save({
    version: 1,
    interviews: [],
    blueprints: [],
    decisions: [],
    blueprintDecisions: [],
  });
}
