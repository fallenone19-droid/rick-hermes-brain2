/**
 * Attention queue — what needs Michael; routine research does not.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { AttentionItem, AttentionKind } from "./types";
import { emitScoutEvent } from "./events";

const STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-attention.json",
);

type Store = { version: 1; items: AttentionItem[] };

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Store;
    return { version: 1, items: parsed.items ?? [] };
  } catch {
    return { version: 1, items: [] };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export async function raiseAttention(input: {
  kind: AttentionKind;
  title: string;
  detail: string;
  scoutRunId?: string;
  opportunityId?: string;
}): Promise<AttentionItem> {
  const store = await load();
  const item: AttentionItem = {
    id: `attn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    kind: input.kind,
    title: input.title,
    detail: input.detail,
    createdAt: new Date().toISOString(),
    scoutRunId: input.scoutRunId,
    opportunityId: input.opportunityId,
    status: "OPEN",
  };
  store.items.push(item);
  await save(store);
  await emitScoutEvent({
    kind: "ATTENTION_RAISED",
    message: `${input.kind}: ${input.title}`,
    scoutRunId: input.scoutRunId,
    opportunityId: input.opportunityId,
    significance: input.kind === "APPROVAL_REQUIRED" ? "important" : "notable",
    payload: { attentionId: item.id, kind: input.kind },
  });
  return item;
}

export async function listAttention(filter?: {
  status?: AttentionItem["status"];
}): Promise<AttentionItem[]> {
  const store = await load();
  return store.items.filter((i) =>
    filter?.status ? i.status === filter.status : true,
  );
}

export async function acknowledgeAttention(
  id: string,
): Promise<AttentionItem | null> {
  const store = await load();
  const item = store.items.find((i) => i.id === id);
  if (!item) return null;
  item.status = "ACKNOWLEDGED";
  await save(store);
  return item;
}
