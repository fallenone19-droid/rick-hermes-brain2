/**
 * Night Shift open-PR disposition + branch/worktree ownership registry.
 * Unknown NS-owned open PRs / orphan worktrees block new mutations.
 */
import fs from "node:fs";
import path from "node:path";

export type OpenPrDispositionKind =
  | "MERGED_VERIFIED"
  | "PARKED_HUMAN"
  | "SUPERSEDED"
  | "NOT_NS_WORK"
  | "RECONCILE_REQUIRED"
  | "ACTIVE_OWNED_MUTATION";

export type OpenPrDisposition = {
  pr: number;
  disposition: OpenPrDispositionKind;
  mutationUnitId?: string | null;
  taskId?: string | null;
  sessionId?: string | null;
  evidence?: string;
  updatedAt: string;
};

export type BranchWorktreeOwnership = {
  ref: string;
  kind: "branch" | "worktree";
  mutationUnitId: string | null;
  taskId: string | null;
  sessionId: string | null;
  disposition:
    | "ACTIVE_OWNED_MUTATION"
    | "SUPERSEDED"
    | "NOT_NS_WORK"
    | "PARKED_HUMAN"
    | "RECONCILE_REQUIRED"
    | "UNKNOWN";
  lastVerifiedBase?: string | null;
  lastVerifiedHead?: string | null;
  mayResume: boolean;
  updatedAt: string;
};

export type OwnershipRegistry = {
  schema: "rick.night-shift.ownership-registry.v1";
  updatedAt: string;
  openPrDispositions: OpenPrDisposition[];
  branchWorktrees: BranchWorktreeOwnership[];
};

export const DEFAULT_OWNERSHIP_REGISTRY_PATH =
  "rick/reviews/night-shift/NIGHT_SHIFT_OWNERSHIP_REGISTRY.json";

export function createEmptyOwnershipRegistry(nowIso?: string): OwnershipRegistry {
  return {
    schema: "rick.night-shift.ownership-registry.v1",
    updatedAt: nowIso || new Date().toISOString(),
    openPrDispositions: [],
    branchWorktrees: [],
  };
}

export function loadOwnershipRegistry(
  filePath = DEFAULT_OWNERSHIP_REGISTRY_PATH,
): OwnershipRegistry {
  if (!fs.existsSync(filePath)) return createEmptyOwnershipRegistry();
  try {
    const data = JSON.parse(fs.readFileSync(filePath, "utf8")) as OwnershipRegistry;
    if (data?.schema !== "rick.night-shift.ownership-registry.v1") {
      return createEmptyOwnershipRegistry();
    }
    return data;
  } catch {
    return createEmptyOwnershipRegistry();
  }
}

export function saveOwnershipRegistry(
  registry: OwnershipRegistry,
  filePath = DEFAULT_OWNERSHIP_REGISTRY_PATH,
): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const next = { ...registry, updatedAt: new Date().toISOString() };
  fs.writeFileSync(filePath, JSON.stringify(next, null, 2) + "\n");
}

const BLOCKING_MISSING = true;

export function evaluateOpenPrDispositionGate(opts: {
  registry: OwnershipRegistry;
  /** Night-Shift-relevant open PR numbers under consideration. */
  relevantOpenPrs: number[];
}): {
  ok: boolean;
  reason: string;
  undispositioned: number[];
  dispositions: OpenPrDisposition[];
} {
  const map = new Map(
    opts.registry.openPrDispositions.map((d) => [d.pr, d] as const),
  );
  const undispositioned: number[] = [];
  for (const pr of opts.relevantOpenPrs) {
    if (!map.has(pr)) undispositioned.push(pr);
  }
  if (undispositioned.length > 0 && BLOCKING_MISSING) {
    return {
      ok: false,
      reason: "undispositioned_open_ns_pr",
      undispositioned,
      dispositions: opts.registry.openPrDispositions,
    };
  }
  return {
    ok: true,
    reason: "all_relevant_prs_dispositioned",
    undispositioned: [],
    dispositions: opts.registry.openPrDispositions,
  };
}

export function evaluateBranchWorktreeOwnershipGate(opts: {
  registry: OwnershipRegistry;
  /** Candidate refs discovered as Night-Shift-owned or under NS naming. */
  candidateRefs: string[];
}): {
  ok: boolean;
  reason: string;
  orphans: string[];
} {
  const byRef = new Map(opts.registry.branchWorktrees.map((b) => [b.ref, b]));
  const orphans: string[] = [];
  for (const ref of opts.candidateRefs) {
    const row = byRef.get(ref);
    if (!row || row.disposition === "UNKNOWN") {
      orphans.push(ref);
      continue;
    }
    if (
      row.disposition !== "ACTIVE_OWNED_MUTATION" &&
      row.disposition !== "SUPERSEDED" &&
      row.disposition !== "NOT_NS_WORK" &&
      row.disposition !== "PARKED_HUMAN" &&
      row.disposition !== "RECONCILE_REQUIRED"
    ) {
      orphans.push(ref);
    }
  }
  if (orphans.length > 0) {
    return {
      ok: false,
      reason: "orphan_branch_worktree",
      orphans,
    };
  }
  return { ok: true, reason: "branch_worktree_ownership_ok", orphans: [] };
}

export function upsertOpenPrDisposition(
  registry: OwnershipRegistry,
  disposition: OpenPrDisposition,
): OwnershipRegistry {
  const rest = registry.openPrDispositions.filter((d) => d.pr !== disposition.pr);
  return {
    ...registry,
    openPrDispositions: [...rest, disposition],
    updatedAt: disposition.updatedAt,
  };
}

export function upsertBranchWorktreeOwnership(
  registry: OwnershipRegistry,
  row: BranchWorktreeOwnership,
): OwnershipRegistry {
  const rest = registry.branchWorktrees.filter((b) => b.ref !== row.ref);
  return {
    ...registry,
    branchWorktrees: [...rest, row],
    updatedAt: row.updatedAt,
  };
}

export function evaluatePreMutationOwnershipGates(opts: {
  registry: OwnershipRegistry;
  relevantOpenPrs: number[];
  candidateRefs: string[];
}): {
  ok: boolean;
  reason: string;
  openPr: ReturnType<typeof evaluateOpenPrDispositionGate>;
  branch: ReturnType<typeof evaluateBranchWorktreeOwnershipGate>;
} {
  const openPr = evaluateOpenPrDispositionGate({
    registry: opts.registry,
    relevantOpenPrs: opts.relevantOpenPrs,
  });
  if (!openPr.ok) {
    return { ok: false, reason: openPr.reason, openPr, branch: evaluateBranchWorktreeOwnershipGate({ registry: opts.registry, candidateRefs: [] }) };
  }
  const branch = evaluateBranchWorktreeOwnershipGate({
    registry: opts.registry,
    candidateRefs: opts.candidateRefs,
  });
  if (!branch.ok) {
    return { ok: false, reason: branch.reason, openPr, branch };
  }
  return { ok: true, reason: "ownership_gates_pass", openPr, branch };
}
