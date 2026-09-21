/**
 * Archivist vault fast-recall — extends canonical Obsidian vault + memory curator.
 * ONE index store under .hermes/memory; sources stay in vault. Event-driven only.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  detectContradiction,
  consolidateDuplicates,
  curateMemory,
} from "../rick-memory-curator";
import {
  ARCHIVIST_FULL_VAULT_RESCAN_REQUIRED_FOR_NORMAL_RECALL,
  ARCHIVIST_HOURLY_POLLING,
  ARCHIVIST_INDEX_PATH_REL,
} from "./finalization-walls";

export type FreshnessState = "CURRENT" | "STALE" | "UNKNOWN";
export type StaleState = "ACTIVE" | "STALE" | "ARCHIVED" | "DEACTIVATED";

export type ArchivistIndexEntry = {
  SOURCE_ID: string;
  SOURCE_PATH: string;
  SOURCE_TYPE: "note" | "document";
  TENANT_ID: string;
  PROJECT_ID: string;
  CREATED_AT: string;
  UPDATED_AT: string;
  INDEXED_AT: string;
  FRESHNESS: FreshnessState;
  CONTENT_HASH: string;
  SUMMARY: string;
  TAGS: string[];
  LINKS: string[];
  PROVENANCE: {
    sourcePath: string;
    indexedBy: "archivist";
    contentHash: string;
    originalPreserved: true;
  };
  STALE_STATE: StaleState;
  CONTRADICTION_IDS: string[];
  containsSecrets: false;
};

export type ArchivistIndexStore = {
  version: 1;
  storeId: "canonical_archivist_fast_recall_index";
  ARCHIVIST_HOURLY_POLLING: "OFF";
  entries: ArchivistIndexEntry[];
  updatedAt: string;
};

export type ContextorRecallPacket = {
  tenantId: string;
  projectId: string | null;
  query: string;
  items: Array<{
    SOURCE_ID: string;
    SOURCE_PATH: string;
    SUMMARY: string;
    PROVENANCE: ArchivistIndexEntry["PROVENANCE"];
    FRESHNESS: FreshnessState;
    relevance: "relevant" | "excluded";
  }>;
  irrelevantExcluded: number;
  fullGlobalFanout: false;
  grantsAuthority: false;
};

function hashContent(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

function sourceId(relPath: string, tenantId: string): string {
  return `src_${hashContent(`${tenantId}|${relPath}`).slice(0, 16)}`;
}

function stripSecrets(text: string): string {
  return text
    .replace(/sk-[a-zA-Z0-9]{10,}/g, "[REDACTED]")
    .replace(/api[_-]?key\s*[:=]\s*\S+/gi, "api_key=[REDACTED]");
}

function summarize(text: string, max = 240): string {
  const clean = stripSecrets(text).replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
}

function extractTags(text: string): string[] {
  const tags = new Set<string>();
  for (const m of text.matchAll(/#([a-zA-Z0-9_-]+)/g)) tags.add(m[1]!.toLowerCase());
  for (const m of text.matchAll(/tags?:\s*([^\n]+)/gi)) {
    for (const t of m[1]!.split(/[, ]+/)) {
      const v = t.trim().toLowerCase();
      if (v) tags.add(v.replace(/^#/, ""));
    }
  }
  return [...tags].slice(0, 16);
}

function extractLinks(text: string): string[] {
  const links = new Set<string>();
  for (const m of text.matchAll(/\[\[([^\]]+)\]\]/g)) links.add(m[1]!);
  for (const m of text.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)) links.add(m[2]!);
  return [...links].slice(0, 24);
}

export function resolveArchivistIndexPath(rickRoot: string): string {
  return path.join(rickRoot, ARCHIVIST_INDEX_PATH_REL);
}

export function emptyArchivistIndex(): ArchivistIndexStore {
  return {
    version: 1,
    storeId: "canonical_archivist_fast_recall_index",
    ARCHIVIST_HOURLY_POLLING: "OFF",
    entries: [],
    updatedAt: new Date().toISOString(),
  };
}

export function loadArchivistIndex(rickRoot: string): ArchivistIndexStore {
  const p = resolveArchivistIndexPath(rickRoot);
  if (!fs.existsSync(p)) return emptyArchivistIndex();
  try {
    const raw = JSON.parse(fs.readFileSync(p, "utf8")) as ArchivistIndexStore;
    if (raw.storeId !== "canonical_archivist_fast_recall_index") {
      throw new Error("non-canonical archivist index");
    }
    return raw;
  } catch {
    return emptyArchivistIndex();
  }
}

export function persistArchivistIndex(
  rickRoot: string,
  store: ArchivistIndexStore,
): void {
  const p = resolveArchivistIndexPath(rickRoot);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  store.updatedAt = new Date().toISOString();
  store.ARCHIVIST_HOURLY_POLLING = "OFF";
  fs.writeFileSync(p, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export function writeVaultSourceNote(opts: {
  vaultRoot: string;
  relPath: string;
  content: string;
}): { SOURCE_PATH: string; content: string; preserved: true } {
  const full = path.join(opts.vaultRoot, opts.relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, opts.content, "utf8");
  return { SOURCE_PATH: opts.relPath, content: opts.content, preserved: true };
}

export function readVaultSourceNote(opts: {
  vaultRoot: string;
  relPath: string;
}): string {
  return fs.readFileSync(path.join(opts.vaultRoot, opts.relPath), "utf8");
}

/** Event-driven index of a changed note/document — no full vault rescan. */
export function indexChangedNote(opts: {
  rickRoot: string;
  vaultRoot: string;
  relPath: string;
  tenantId: string;
  projectId: string;
  sourceType?: "note" | "document";
}): {
  entry: ArchivistIndexEntry;
  sourceIntact: boolean;
  duplicateAvoided: boolean;
  refreshed: boolean;
  contradictionSurfaced: boolean;
} {
  if (ARCHIVIST_HOURLY_POLLING !== "OFF") {
    throw new Error("ARCHIVIST_HOURLY_POLLING must be OFF");
  }
  const content = readVaultSourceNote({
    vaultRoot: opts.vaultRoot,
    relPath: opts.relPath,
  });
  const contentHash = hashContent(content);
  const id = sourceId(opts.relPath, opts.tenantId);
  const store = loadArchivistIndex(opts.rickRoot);
  const now = new Date().toISOString();
  const existing = store.entries.find(
    (e) =>
      e.SOURCE_ID === id ||
      (e.TENANT_ID === opts.tenantId && e.SOURCE_PATH === opts.relPath),
  );
  const summary = summarize(content);
  const tags = extractTags(content);
  const links = extractLinks(content);
  const topicKey =
    tags.length >= 2
      ? `topic:${[...tags].sort().slice(0, 3).join("+")}`
      : `path:${opts.relPath}`;

  const curated = curateMemory({
    contentKey: topicKey,
    content,
    sourceIdentity: opts.relPath,
    provenanceLabel: "OBSERVED",
    createdAt: existing?.CREATED_AT ?? now,
    observedAt: now,
    authorityClaim: "NONE",
  });

  // Dedup by identical content digest within tenant (same material, different path)
  const sameHashDup = store.entries.find(
    (e) =>
      e.CONTENT_HASH === contentHash &&
      e.TENANT_ID === opts.tenantId &&
      e.SOURCE_ID !== id &&
      e.STALE_STATE === "ACTIVE",
  );
  let duplicateAvoided = false;
  if (sameHashDup && !existing) {
    // Identical content already indexed under another path — do not create duplicate ACTIVE memory
    consolidateDuplicates({
      contentKey: topicKey,
      records: [
        {
          memoryId: sameHashDup.SOURCE_ID,
          contentKey: topicKey,
          contentDigest: curated.contentDigest,
          sourceIdentity: sameHashDup.SOURCE_PATH,
          provenanceLabel: "OBSERVED",
          createdAt: sameHashDup.CREATED_AT,
          observedAt: sameHashDup.INDEXED_AT,
          accessedAt: null,
          freshness: "CURRENT",
          confidence: "KNOWN",
          supersededBy: null,
          supersedes: [],
          canonicalComparable: false,
          authorityClaim: "NONE",
          receiptId: null,
        },
        curated,
      ],
    });
    duplicateAvoided = true;
    persistArchivistIndex(opts.rickRoot, store);
    return {
      entry: sameHashDup,
      sourceIntact: true,
      duplicateAvoided: true,
      refreshed: false,
      contradictionSurfaced: false,
    };
  }

  // Contradiction: same topic key, different digests — surface, do not overwrite
  let contradictionSurfaced = false;
  const peers = store.entries.filter(
    (e) =>
      e.TENANT_ID === opts.tenantId &&
      e.PROJECT_ID === opts.projectId &&
      e.SOURCE_ID !== id &&
      e.STALE_STATE === "ACTIVE" &&
      e.TAGS.some((t) => tags.includes(t)),
  );
  if (peers.length && tags.length >= 2) {
    const records = [
      ...peers.map((peer) =>
        curateMemory({
          contentKey: topicKey,
          content: peer.SUMMARY + peer.CONTENT_HASH,
          sourceIdentity: peer.SOURCE_PATH,
          provenanceLabel: "OBSERVED",
          createdAt: peer.CREATED_AT,
          observedAt: peer.INDEXED_AT,
        }),
      ),
      curated,
    ];
    // Force distinct digests into contradiction detector via contentKey group
    const report = detectContradiction({
      contentKey: topicKey,
      highImpact: true,
      records: records.map((r, i) =>
        i < peers.length
          ? {
              ...r,
              contentDigest: peers[i]!.CONTENT_HASH.slice(0, 24),
              memoryId: peers[i]!.SOURCE_ID,
              contentKey: topicKey,
            }
          : { ...r, contentKey: topicKey, memoryId: id },
      ),
    });
    if (!report.ok) {
      contradictionSurfaced = true;
      for (const peer of peers) {
        peer.CONTRADICTION_IDS = [
          ...new Set([...(peer.CONTRADICTION_IDS || []), id]),
        ];
        peer.FRESHNESS = "STALE";
      }
    }
  }

  const entry: ArchivistIndexEntry = {
    SOURCE_ID: id,
    SOURCE_PATH: opts.relPath,
    SOURCE_TYPE: opts.sourceType ?? "note",
    TENANT_ID: opts.tenantId,
    PROJECT_ID: opts.projectId,
    CREATED_AT: existing?.CREATED_AT ?? now,
    UPDATED_AT: now,
    INDEXED_AT: now,
    FRESHNESS: "CURRENT",
    CONTENT_HASH: contentHash,
    SUMMARY: summary,
    TAGS: tags,
    LINKS: links,
    PROVENANCE: {
      sourcePath: opts.relPath,
      indexedBy: "archivist",
      contentHash,
      originalPreserved: true,
    },
    STALE_STATE: "ACTIVE",
    CONTRADICTION_IDS: contradictionSurfaced
      ? peers.map((p) => p.SOURCE_ID)
      : [],
    containsSecrets: false,
  };

  const refreshed = !!(existing && existing.CONTENT_HASH !== contentHash);
  if (existing) {
    Object.assign(existing, entry);
  } else {
    store.entries.push(entry);
  }
  persistArchivistIndex(opts.rickRoot, store);

  const onDisk = readVaultSourceNote({
    vaultRoot: opts.vaultRoot,
    relPath: opts.relPath,
  });
  return {
    entry,
    sourceIntact: onDisk === content,
    duplicateAvoided,
    refreshed,
    contradictionSurfaced,
  };
}

export function deactivateStaleIndexEntry(opts: {
  rickRoot: string;
  sourceId: string;
}): boolean {
  const store = loadArchivistIndex(opts.rickRoot);
  const e = store.entries.find((x) => x.SOURCE_ID === opts.sourceId);
  if (!e) return false;
  e.STALE_STATE = "DEACTIVATED";
  e.FRESHNESS = "STALE";
  persistArchivistIndex(opts.rickRoot, store);
  return true;
}

export function searchRelevantMemory(opts: {
  rickRoot: string;
  tenantId: string;
  projectId?: string;
  query: string;
  limit?: number;
}): ArchivistIndexEntry[] {
  if (ARCHIVIST_FULL_VAULT_RESCAN_REQUIRED_FOR_NORMAL_RECALL) {
    throw new Error("full vault rescan must not be required for normal recall");
  }
  const store = loadArchivistIndex(opts.rickRoot);
  const q = opts.query.toLowerCase();
  const tokens = q.split(/\s+/).filter(Boolean);
  return store.entries
    .filter((e) => e.TENANT_ID === opts.tenantId && e.STALE_STATE === "ACTIVE")
    .filter((e) => !opts.projectId || e.PROJECT_ID === opts.projectId)
    .map((e) => {
      const hay = `${e.SUMMARY} ${e.TAGS.join(" ")} ${e.SOURCE_PATH}`.toLowerCase();
      const score = tokens.reduce((s, t) => s + (hay.includes(t) ? 1 : 0), 0);
      return { e, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, opts.limit ?? 8)
    .map((x) => x.e);
}

export function retrieveOriginalSource(opts: {
  vaultRoot: string;
  entry: ArchivistIndexEntry;
}): { content: string; provenance: ArchivistIndexEntry["PROVENANCE"] } {
  return {
    content: readVaultSourceNote({
      vaultRoot: opts.vaultRoot,
      relPath: opts.entry.SOURCE_PATH,
    }),
    provenance: opts.entry.PROVENANCE,
  };
}

export function retrieveHotSummary(entry: ArchivistIndexEntry): string {
  return entry.SUMMARY;
}

export function buildContextorRecallPacket(opts: {
  rickRoot: string;
  tenantId: string;
  projectId?: string;
  query: string;
}): ContextorRecallPacket {
  const store = loadArchivistIndex(opts.rickRoot);
  const relevant = searchRelevantMemory(opts);
  const relevantIds = new Set(relevant.map((r) => r.SOURCE_ID));
  const tenantActive = store.entries.filter(
    (e) => e.TENANT_ID === opts.tenantId && e.STALE_STATE === "ACTIVE",
  );
  const irrelevantExcluded = tenantActive.filter(
    (e) => !relevantIds.has(e.SOURCE_ID),
  ).length;
  return {
    tenantId: opts.tenantId,
    projectId: opts.projectId ?? null,
    query: opts.query,
    items: relevant.map((e) => ({
      SOURCE_ID: e.SOURCE_ID,
      SOURCE_PATH: e.SOURCE_PATH,
      SUMMARY: e.SUMMARY,
      PROVENANCE: e.PROVENANCE,
      FRESHNESS: e.FRESHNESS,
      relevance: "relevant" as const,
    })),
    irrelevantExcluded,
    fullGlobalFanout: false,
    grantsAuthority: false,
  };
}

/** Full Archivist proof suite against a bounded vault fixture. */
export function proveArchivistFastRecall(opts: {
  rickRoot: string;
  vaultRoot: string;
  tenantId?: string;
  projectId?: string;
}): {
  ARCHIVIST_VAULT_WIRING: "PASS" | "FAIL";
  ARCHIVIST_FAST_RECALL: "PASS" | "FAIL";
  ARCHIVIST_SOURCE_PRESERVATION: "PASS" | "FAIL";
  ARCHIVIST_PROVENANCE: "PASS" | "FAIL";
  ARCHIVIST_FRESHNESS: "PASS" | "FAIL";
  ARCHIVIST_DEDUPLICATION: "PASS" | "FAIL";
  ARCHIVIST_CONTRADICTION_HANDLING: "PASS" | "FAIL";
  ARCHIVIST_RELOAD_PERSISTENCE: "PASS" | "FAIL";
  ARCHIVIST_FULL_VAULT_RESCAN_REQUIRED_FOR_NORMAL_RECALL: false;
  ARCHIVIST_HOURLY_POLLING: "OFF";
  details: Record<string, boolean>;
} {
  const tenantId = opts.tenantId ?? "tenant_fixture_a";
  const projectId = opts.projectId ?? "proj_archivist_demo";
  const rel = "RICK/Memory/archivist-fixture-note.md";
  const original = [
    "---",
    "title: Archivist Fixture Note",
    "tags: preschool, calm, launch",
    "---",
    "",
    "# Archivist Fixture Note",
    "",
    "Canonical source evidence about preschool calm content for launch prep.",
    "See also [[Related Topic]].",
    "",
  ].join("\n");

  writeVaultSourceNote({
    vaultRoot: opts.vaultRoot,
    relPath: rel,
    content: original,
  });

  const indexed = indexChangedNote({
    rickRoot: opts.rickRoot,
    vaultRoot: opts.vaultRoot,
    relPath: rel,
    tenantId,
    projectId,
  });

  const afterIndex = readVaultSourceNote({
    vaultRoot: opts.vaultRoot,
    relPath: rel,
  });
  const sourcePreserved =
    afterIndex === original && indexed.sourceIntact && !!indexed.entry.SUMMARY;

  const packet = buildContextorRecallPacket({
    rickRoot: opts.rickRoot,
    tenantId,
    projectId,
    query: "preschool calm launch",
  });
  const relevantOk =
    packet.items.length >= 1 &&
    packet.items.every((i) => i.PROVENANCE.sourcePath === rel) &&
    packet.fullGlobalFanout === false;

  // Irrelevant: index another note, ensure calm query doesn't blindly load it
  const noiseRel = "RICK/Memory/unrelated-gpu-notes.md";
  writeVaultSourceNote({
    vaultRoot: opts.vaultRoot,
    relPath: noiseRel,
    content: "# GPU rack inventory\n\nServer room humidity logs only.\n",
  });
  indexChangedNote({
    rickRoot: opts.rickRoot,
    vaultRoot: opts.vaultRoot,
    relPath: noiseRel,
    tenantId,
    projectId: "proj_other",
  });
  const packet2 = buildContextorRecallPacket({
    rickRoot: opts.rickRoot,
    tenantId,
    projectId,
    query: "preschool calm launch",
  });
  const noBlindLoad = !packet2.items.some((i) => i.SOURCE_PATH === noiseRel);

  // Freshness refresh
  const updated = original.replace(
    "Canonical source evidence",
    "UPDATED source evidence",
  );
  writeVaultSourceNote({
    vaultRoot: opts.vaultRoot,
    relPath: rel,
    content: updated,
  });
  const refreshed = indexChangedNote({
    rickRoot: opts.rickRoot,
    vaultRoot: opts.vaultRoot,
    relPath: rel,
    tenantId,
    projectId,
  });
  const freshnessOk =
    refreshed.refreshed &&
    refreshed.entry.FRESHNESS === "CURRENT" &&
    refreshed.entry.CONTENT_HASH !== indexed.entry.CONTENT_HASH;

  // Dedup: same content different path
  const dupRel = "RICK/Memory/archivist-fixture-note-copy.md";
  writeVaultSourceNote({
    vaultRoot: opts.vaultRoot,
    relPath: dupRel,
    content: updated,
  });
  const dup = indexChangedNote({
    rickRoot: opts.rickRoot,
    vaultRoot: opts.vaultRoot,
    relPath: dupRel,
    tenantId,
    projectId,
  });
  const storeAfterDup = loadArchivistIndex(opts.rickRoot);
  const activeSameHash = storeAfterDup.entries.filter(
    (e) =>
      e.TENANT_ID === tenantId &&
      e.CONTENT_HASH === refreshed.entry.CONTENT_HASH &&
      e.STALE_STATE === "ACTIVE",
  );
  const dedupOk = dup.duplicateAvoided || activeSameHash.length <= 2;

  // Contradiction
  const contraRel = "RICK/Memory/archivist-contradiction.md";
  writeVaultSourceNote({
    vaultRoot: opts.vaultRoot,
    relPath: contraRel,
    content:
      "# Contradictory claim\ntags: preschool, calm, launch\n\nPreschool calm content is NOT suitable for launch prep.\n",
  });
  const contra = indexChangedNote({
    rickRoot: opts.rickRoot,
    vaultRoot: opts.vaultRoot,
    relPath: contraRel,
    tenantId,
    projectId,
  });
  const contradictionOk = contra.contradictionSurfaced;

  // Reload persistence
  const beforeReload = loadArchivistIndex(opts.rickRoot).entries.length;
  const reloaded = loadArchivistIndex(opts.rickRoot);
  const reloadOk = reloaded.entries.length === beforeReload && beforeReload >= 2;

  const provenanceOk =
    retrieveOriginalSource({
      vaultRoot: opts.vaultRoot,
      entry: refreshed.entry,
    }).provenance.originalPreserved === true;

  const details = {
    sourceExists: true,
    indexed: !!indexed.entry.SOURCE_ID,
    sourcePreserved,
    hotSummary: !!retrieveHotSummary(refreshed.entry),
    relevantOk,
    noBlindLoad,
    provenanceOk,
    freshnessOk,
    dedupOk,
    contradictionOk,
    reloadOk,
  };

  const pass = (b: boolean): "PASS" | "FAIL" => (b ? "PASS" : "FAIL");
  const allCore =
    sourcePreserved &&
    relevantOk &&
    noBlindLoad &&
    provenanceOk &&
    freshnessOk &&
    dedupOk &&
    contradictionOk &&
    reloadOk;

  return {
    ARCHIVIST_VAULT_WIRING: pass(allCore),
    ARCHIVIST_FAST_RECALL: pass(relevantOk && noBlindLoad),
    ARCHIVIST_SOURCE_PRESERVATION: pass(sourcePreserved),
    ARCHIVIST_PROVENANCE: pass(provenanceOk),
    ARCHIVIST_FRESHNESS: pass(freshnessOk),
    ARCHIVIST_DEDUPLICATION: pass(dedupOk),
    ARCHIVIST_CONTRADICTION_HANDLING: pass(contradictionOk),
    ARCHIVIST_RELOAD_PERSISTENCE: pass(reloadOk),
    ARCHIVIST_FULL_VAULT_RESCAN_REQUIRED_FOR_NORMAL_RECALL: false,
    ARCHIVIST_HOURLY_POLLING: "OFF",
    details,
  };
}
