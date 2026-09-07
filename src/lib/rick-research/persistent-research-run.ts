/**
 * Stage 9 — ResearchRun prepare / validate / scrub for durable persistence.
 * Does not execute research or rewrite LIVE→CACHED merely because stored.
 */
import type {
  ResearchClaim,
  ResearchEvidence,
  ResearchMode,
  ResearchRun,
  ResearchRunStatus,
  ResearchRunSummary,
  ResearchSynthesis,
} from "@/lib/rick-research/types";
import { RESEARCH_RUN_SCHEMA_VERSION } from "@/lib/rick-research/types";
import { nowIso } from "@/lib/rick-research/ids";

const SAFE_ID_RE = /^[a-z][a-z0-9_]*$/i;

const MODES: readonly ResearchMode[] = ["live", "mixed", "fixture"];
const STATUSES: readonly ResearchRunStatus[] = [
  "planned",
  "running",
  "completed",
  "partial",
  "failed",
];

const SECRET_ENV_KEYS = [
  "BRAVE_SEARCH_API_KEY",
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "OLLAMA_API_KEY",
];

const SECRET_KEY_RE =
  /^(authorization|api[_-]?key|access[_-]?token|refresh[_-]?token|secret|password|cookie|set-cookie|x-api-key)$/i;

/**
 * Reject path traversal / unsafe run IDs before any filesystem use.
 */
export function assertSafeResearchRunId(id: string): string {
  if (!id || typeof id !== "string") {
    throw new Error("UNSAFE_ID: empty research run id");
  }
  if (
    id.includes("..") ||
    id.includes("/") ||
    id.includes("\\") ||
    id.includes("\0") ||
    id.startsWith(".")
  ) {
    throw new Error(`UNSAFE_ID: path traversal rejected (${id})`);
  }
  if (!SAFE_ID_RE.test(id)) {
    throw new Error(`UNSAFE_ID: invalid characters (${id})`);
  }
  if (id.length > 120) {
    throw new Error("UNSAFE_ID: id too long");
  }
  return id;
}

function collectEnvSecrets(): string[] {
  const out: string[] = [];
  for (const k of SECRET_ENV_KEYS) {
    const v = process.env[k];
    if (v && v.length >= 4) out.push(v);
  }
  return out;
}

function scrubValue(value: unknown, secrets: string[]): unknown {
  if (typeof value === "string") {
    let s = value;
    for (const secret of secrets) {
      if (secret && s.includes(secret)) {
        s = s.split(secret).join("[REDACTED_SECRET]");
      }
    }
    return s;
  }
  if (Array.isArray(value)) {
    return value.map((v) => scrubValue(v, secrets));
  }
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (SECRET_KEY_RE.test(k)) {
        out[k] = "[REDACTED_SECRET]";
        continue;
      }
      // Drop dangerous header bags if present
      if (
        k === "headers" ||
        k === "requestHeaders" ||
        k === "authorizationHeader"
      ) {
        continue;
      }
      out[k] = scrubValue(v, secrets);
    }
    return out;
  }
  return value;
}

/**
 * Deep-scrub secrets from a run before persistence.
 * Raw evidence remains data (string), never executed.
 */
export function scrubResearchRunSecrets(run: ResearchRun): ResearchRun {
  const secrets = collectEnvSecrets();
  return scrubValue(structuredClone(run), secrets) as ResearchRun;
}

export function summarizeResearchRun(run: ResearchRun): ResearchRunSummary {
  return {
    id: run.id,
    createdAt: run.createdAt,
    updatedAt: run.updatedAt ?? run.completedAt ?? run.createdAt,
    status: run.status,
    mode: run.mode,
    goal: run.researchPlan?.normalizedGoal ?? run.question,
    originalRequest: run.originalRequest ?? run.question,
    evidenceCount: run.evidence?.length ?? 0,
    claimCount: run.extractedClaims?.length ?? 0,
    synthesisCount: run.syntheses?.length ?? 0,
    warningCount: run.warnings?.length ?? 0,
    tags: [
      run.mode,
      run.status,
      ...(run.researchPlan?.purpose ? [run.researchPlan.purpose] : []),
    ],
  };
}

function isIsoLike(s: unknown): boolean {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}T/.test(s);
}

export function validatePersistedResearchRun(raw: Record<string, unknown>): {
  ok: boolean;
  fatal: boolean;
  errors: string[];
  warnings: string[];
  run?: ResearchRun;
} {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (typeof raw.id !== "string") errors.push("id required");
  else {
    try {
      assertSafeResearchRunId(raw.id);
    } catch (e) {
      errors.push(String(e));
    }
  }

  if (!MODES.includes(raw.mode as ResearchMode)) {
    errors.push(`invalid mode: ${String(raw.mode)} (refusing to default to live)`);
  }
  if (!STATUSES.includes(raw.status as ResearchRunStatus)) {
    errors.push(`invalid status: ${String(raw.status)}`);
  }
  if (typeof raw.question !== "string" || !raw.question.trim()) {
    errors.push("question required");
  }
  if (!isIsoLike(raw.createdAt)) errors.push("createdAt must be ISO timestamp");

  // Version boundary (migration hook lives at load; reject unknown here too)
  if (raw.version != null) {
    if (typeof raw.version !== "number") {
      errors.push(`UNSUPPORTED_RESEARCH_RUN_VERSION: ${String(raw.version)}`);
    } else if (raw.version > RESEARCH_RUN_SCHEMA_VERSION || raw.version < 1) {
      errors.push(`UNSUPPORTED_RESEARCH_RUN_VERSION: ${raw.version}`);
    }
  }

  if (errors.length) {
    return { ok: false, fatal: true, errors, warnings };
  }

  const run = raw as unknown as ResearchRun;

  // Referential integrity — warnings (do not silently delete)
  const evidenceIds = new Set((run.evidence ?? []).map((e) => e.id));
  for (const c of run.extractedClaims ?? []) {
    for (const eid of c.evidenceIds ?? []) {
      if (!evidenceIds.has(eid)) {
        warnings.push(`MISSING_EVIDENCE_REF: claim ${c.id} → ${eid}`);
      }
    }
    if (c.truthStatus && c.truthStatus !== "NOT_EVALUATED") {
      warnings.push(
        `UNEXPECTED_TRUTH_STATUS: claim ${c.id} has ${c.truthStatus}`,
      );
    }
  }
  const claimIds = new Set((run.extractedClaims ?? []).map((c) => c.id));
  for (const syn of run.syntheses ?? []) {
    for (const cid of syn.sourceClaimIds ?? []) {
      if (claimIds.size && !claimIds.has(cid)) {
        // sourceClaimIds may be subset; also check statement claimIds
        warnings.push(`MISSING_CLAIM_REF: synthesis ${syn.id} → claim ${cid}`);
      }
    }
    for (const eid of syn.sourceEvidenceIds ?? []) {
      if (!evidenceIds.has(eid)) {
        warnings.push(
          `MISSING_EVIDENCE_REF: synthesis ${syn.id} → evidence ${eid}`,
        );
      }
    }
    for (const stmt of syn.statements ?? []) {
      for (const cid of stmt.claimIds ?? []) {
        if (claimIds.size && !claimIds.has(cid)) {
          warnings.push(
            `MISSING_CLAIM_REF: statement ${stmt.id} → claim ${cid}`,
          );
        }
      }
      for (const eid of stmt.evidenceIds ?? []) {
        if (!evidenceIds.has(eid)) {
          warnings.push(
            `MISSING_EVIDENCE_REF: statement ${stmt.id} → evidence ${eid}`,
          );
        }
      }
    }
  }

  // search→page provenance soft check
  for (const e of run.evidence ?? []) {
    const from = e.metadata?.discoveredFromEvidenceId;
    if (typeof from === "string" && from && !evidenceIds.has(from)) {
      warnings.push(
        `MISSING_PROVENANCE_REF: page ${e.id} discoveredFrom ${from}`,
      );
    }
  }

  return {
    ok: true,
    fatal: false,
    errors,
    warnings,
    run,
  };
}

/**
 * Prepare a run for durable save: version, updatedAt, scrub secrets.
 * Does NOT convert LIVE→CACHED.
 */
export function prepareRunForPersistence(run: ResearchRun): ResearchRun {
  assertSafeResearchRunId(run.id);
  if (!MODES.includes(run.mode)) {
    throw new Error(`Cannot persist invalid mode: ${String(run.mode)}`);
  }
  if (!STATUSES.includes(run.status)) {
    throw new Error(`Cannot persist invalid status: ${String(run.status)}`);
  }

  const createdAt = run.createdAt || nowIso();
  let completedAt = run.completedAt;
  if (
    (run.status === "running" || run.status === "planned") &&
    completedAt
  ) {
    // Do not keep completion timestamp while still running
    completedAt = undefined;
  }
  if (
    (run.status === "completed" ||
      run.status === "partial" ||
      run.status === "failed") &&
    !completedAt
  ) {
    completedAt = nowIso();
  }

  const base: ResearchRun = {
    ...run,
    version: RESEARCH_RUN_SCHEMA_VERSION,
    createdAt,
    updatedAt: nowIso(),
    completedAt,
    originalRequest: run.originalRequest ?? run.question,
  };

  const scrubbed = scrubResearchRunSecrets(base);

  // Ensure dataKind values are preserved as-is (no LIVE rewrite)
  return scrubbed;
}

/** Round-trip helpers for tests — compare critical provenance fields. */
export function provenanceFingerprint(run: ResearchRun): string {
  const evidence = (run.evidence ?? []).map((e: ResearchEvidence) => ({
    id: e.id,
    dataKind: e.dataKind,
    url: e.url,
    discoveredFrom: e.metadata?.discoveredFromEvidenceId,
    evidenceKind: e.metadata?.evidenceKind,
  }));
  const claims = (run.extractedClaims ?? []).map((c: ResearchClaim) => ({
    id: c.id,
    evidenceIds: c.evidenceIds,
    truthStatus: c.truthStatus ?? "NOT_EVALUATED",
    kind: c.kind,
  }));
  const syn = (run.syntheses ?? []).map((s: ResearchSynthesis) => ({
    id: s.id,
    claimIds: s.sourceClaimIds,
    evidenceIds: s.sourceEvidenceIds,
    statements: s.statements.map((st) => ({
      id: st.id,
      claimIds: st.claimIds,
      evidenceIds: st.evidenceIds,
    })),
  }));
  return JSON.stringify({
    mode: run.mode,
    status: run.status,
    version: run.version,
    evidence,
    claims,
    syn,
    planId: run.researchPlan?.id,
  });
}
