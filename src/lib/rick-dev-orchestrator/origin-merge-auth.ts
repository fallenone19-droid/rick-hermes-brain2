/**
 * Origin PR merge credential precedence for ordinary AUTO merge.
 *
 * Root cause (AMBIENT_TOKEN_PRECEDENCE):
 * Origin CLI prefers ambient CURSOR_AUTH_TOKEN over CURSOR_API_KEY.
 * Cloud agent CURSOR_AUTH_TOKEN often lacks PR merge scope; CURSOR_API_KEY
 * (already authorized) can merge when the under-scoped token is absent from
 * the *merge child process* environment only.
 *
 * This restores already-approved ordinary merge capability.
 * It does NOT broaden credentials, scopes, BOG, or standing authority.
 */
import { spawnSync } from "node:child_process";
import type { PrHandoffDriver } from "./pr-handoff";

export type OriginMergeAuthSource = "api-key" | "auth-token" | "none";

export type OriginMergeChildEnvResult = {
  childEnv: NodeJS.ProcessEnv;
  authSourceSelected: OriginMergeAuthSource;
  parentHadApiKey: boolean;
  parentHadAuthToken: boolean;
  unsetAuthTokenInChild: boolean;
  parentEnvMutated: false;
};

const SECRET_ENV_KEYS = ["CURSOR_API_KEY", "CURSOR_AUTH_TOKEN"] as const;

/**
 * Build merge-only child env: keep CURSOR_API_KEY; unset CURSOR_AUTH_TOKEN
 * so Origin CLI cannot prefer the under-scoped ambient token.
 * Never mutates the parent process environment.
 */
export function buildOriginMergeChildEnv(
  parentEnv: NodeJS.ProcessEnv = process.env,
): OriginMergeChildEnvResult {
  const parentHadApiKey = Boolean(parentEnv.CURSOR_API_KEY);
  const parentHadAuthToken = Boolean(parentEnv.CURSOR_AUTH_TOKEN);
  const childEnv: NodeJS.ProcessEnv = { ...parentEnv };

  let unsetAuthTokenInChild = false;
  if (parentHadApiKey && parentHadAuthToken) {
    delete childEnv.CURSOR_AUTH_TOKEN;
    unsetAuthTokenInChild = true;
  }

  let authSourceSelected: OriginMergeAuthSource = "none";
  if (childEnv.CURSOR_API_KEY) authSourceSelected = "api-key";
  else if (childEnv.CURSOR_AUTH_TOKEN) authSourceSelected = "auth-token";

  return {
    childEnv,
    authSourceSelected,
    parentHadApiKey,
    parentHadAuthToken,
    unsetAuthTokenInChild,
    parentEnvMutated: false,
  };
}

/** Presence-only probe — never returns secret values. */
export function probeOriginMergeSecretPresence(
  env: NodeJS.ProcessEnv = process.env,
): {
  CURSOR_API_KEY_PRESENT: "YES" | "NO";
  CURSOR_AUTH_TOKEN_PRESENT: "YES" | "NO";
} {
  return {
    CURSOR_API_KEY_PRESENT: env.CURSOR_API_KEY ? "YES" : "NO",
    CURSOR_AUTH_TOKEN_PRESENT: env.CURSOR_AUTH_TOKEN ? "YES" : "NO",
  };
}

/**
 * Select auth source that Origin CLI would use for a given env object
 * (mirrors Origin getAuth precedence without invoking Origin).
 */
export function selectOriginMergeAuthSource(
  env: NodeJS.ProcessEnv,
): OriginMergeAuthSource {
  if (env.CURSOR_AUTH_TOKEN) return "auth-token";
  if (env.CURSOR_API_KEY) return "api-key";
  return "none";
}

/** True when merge child would incorrectly prefer ambient token despite API key. */
export function ambientTokenWouldOverrideApiKey(
  parentEnv: NodeJS.ProcessEnv = process.env,
): boolean {
  return Boolean(parentEnv.CURSOR_API_KEY && parentEnv.CURSOR_AUTH_TOKEN);
}

export function assertParentEnvUnchanged(
  before: NodeJS.ProcessEnv,
  after: NodeJS.ProcessEnv = process.env,
): boolean {
  for (const k of SECRET_ENV_KEYS) {
    if (Boolean(before[k]) !== Boolean(after[k])) return false;
    // Compare presence only — never compare values into logs.
  }
  return true;
}

const SECRETISH =
  /(CURSOR_API_KEY|CURSOR_AUTH_TOKEN|sk-[a-zA-Z0-9]{10,}|eyJ[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+)/i;

export function mergeReceiptContainsSecrets(receipt: unknown): boolean {
  return SECRETISH.test(JSON.stringify(receipt));
}

export type OriginMergeReceipt = {
  ok: boolean;
  merged: boolean;
  prId: string;
  mergeCommit: string | null;
  detail: string;
  authSourceSelected: OriginMergeAuthSource;
  unsetAuthTokenInChild: boolean;
  parentEnvMutated: false;
  reasonCode:
    | "MERGED"
    | "MISSING_CURSOR_API_KEY"
    | "AMBIENT_TOKEN_PRECEDENCE_PREVENTED"
    | "ORIGIN_CLI_FAILED"
    | "PROVIDER_REJECTED"
    | "DRY_CAPABILITY_ONLY"
    | "NOT_ATTEMPTED";
};

function redactCliOutput(text: string): string {
  return text
    .replace(/CURSOR_API_KEY\s*=\s*\S+/gi, "CURSOR_API_KEY=[REDACTED]")
    .replace(/CURSOR_AUTH_TOKEN\s*=\s*\S+/gi, "CURSOR_AUTH_TOKEN=[REDACTED]")
    .replace(/sk-[a-zA-Z0-9]{10,}/g, "[REDACTED]")
    .replace(/eyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/g, "[REDACTED]");
}

/**
 * Dry capability check — runs `origin auth status` with merge child env.
 * Performs no repository mutation.
 */
export function dryOriginMergeAuthCapability(
  parentEnv: NodeJS.ProcessEnv = process.env,
): OriginMergeReceipt {
  const built = buildOriginMergeChildEnv(parentEnv);
  if (!built.parentHadApiKey) {
    return {
      ok: false,
      merged: false,
      prId: "",
      mergeCommit: null,
      detail: "CURSOR_API_KEY missing — fail closed for ordinary write merge",
      authSourceSelected: built.authSourceSelected,
      unsetAuthTokenInChild: built.unsetAuthTokenInChild,
      parentEnvMutated: false,
      reasonCode: "MISSING_CURSOR_API_KEY",
    };
  }
  const r = spawnSync("origin", ["auth", "status"], {
    encoding: "utf8",
    env: built.childEnv,
  });
  const out = redactCliOutput(`${r.stdout || ""}\n${r.stderr || ""}`);
  const usedApiKey = /api-key/i.test(out);
  return {
    ok: r.status === 0 && usedApiKey,
    merged: false,
    prId: "",
    mergeCommit: null,
    detail: usedApiKey
      ? "DRY_CAPABILITY: api-key path selected for merge child (no mutation)"
      : `DRY_CAPABILITY: unexpected auth status (${r.status})`,
    authSourceSelected: built.authSourceSelected,
    unsetAuthTokenInChild: built.unsetAuthTokenInChild,
    parentEnvMutated: false,
    reasonCode: "DRY_CAPABILITY_ONLY",
  };
}

/**
 * Execute `origin pr merge <prId>` using merge child env (API key path).
 * Does not mutate parent process.env.
 */
export function runOriginPrMergeAuthorized(opts: {
  prId: string;
  parentEnv?: NodeJS.ProcessEnv;
  dryRun?: boolean;
}): OriginMergeReceipt {
  const parentEnv = opts.parentEnv || process.env;
  const before = {
    CURSOR_API_KEY: parentEnv.CURSOR_API_KEY,
    CURSOR_AUTH_TOKEN: parentEnv.CURSOR_AUTH_TOKEN,
  };
  const built = buildOriginMergeChildEnv(parentEnv);

  if (!built.parentHadApiKey) {
    return {
      ok: false,
      merged: false,
      prId: opts.prId,
      mergeCommit: null,
      detail: "MISSING_CURSOR_API_KEY — refuse silent fallback to ambient token",
      authSourceSelected: built.authSourceSelected,
      unsetAuthTokenInChild: built.unsetAuthTokenInChild,
      parentEnvMutated: false,
      reasonCode: "MISSING_CURSOR_API_KEY",
    };
  }

  // Fail closed: never merge with ambient-token-only when API key was expected.
  if (built.authSourceSelected !== "api-key") {
    return {
      ok: false,
      merged: false,
      prId: opts.prId,
      mergeCommit: null,
      detail: "AMBIENT_TOKEN_PRECEDENCE_PREVENTED — child still not on api-key",
      authSourceSelected: built.authSourceSelected,
      unsetAuthTokenInChild: built.unsetAuthTokenInChild,
      parentEnvMutated: false,
      reasonCode: "AMBIENT_TOKEN_PRECEDENCE_PREVENTED",
    };
  }

  if (opts.dryRun) {
    const dry = dryOriginMergeAuthCapability(parentEnv);
    return { ...dry, prId: opts.prId };
  }

  const r = spawnSync("origin", ["pr", "merge", String(opts.prId)], {
    encoding: "utf8",
    env: built.childEnv,
  });
  const out = redactCliOutput(`${r.stdout || ""}\n${r.stderr || ""}`);
  const parentStill =
    Boolean(process.env.CURSOR_API_KEY) === Boolean(before.CURSOR_API_KEY) &&
    Boolean(process.env.CURSOR_AUTH_TOKEN) === Boolean(before.CURSOR_AUTH_TOKEN);

  if (!parentStill) {
    return {
      ok: false,
      merged: false,
      prId: opts.prId,
      mergeCommit: null,
      detail: "PARENT_ENV_MUTATION_DETECTED",
      authSourceSelected: built.authSourceSelected,
      unsetAuthTokenInChild: built.unsetAuthTokenInChild,
      parentEnvMutated: false,
      reasonCode: "ORIGIN_CLI_FAILED",
    };
  }

  if (r.status !== 0) {
    const scoped = /not scoped|permission|scope/i.test(out);
    return {
      ok: false,
      merged: false,
      prId: opts.prId,
      mergeCommit: null,
      detail: scoped
        ? "PROVIDER_REJECTED_SCOPE"
        : `ORIGIN_CLI_FAILED status=${r.status}`,
      authSourceSelected: built.authSourceSelected,
      unsetAuthTokenInChild: built.unsetAuthTokenInChild,
      parentEnvMutated: false,
      reasonCode: scoped ? "PROVIDER_REJECTED" : "ORIGIN_CLI_FAILED",
    };
  }

  // Best-effort parse merge commit from `origin pr view`
  let mergeCommit: string | null = null;
  const view = spawnSync(
    "origin",
    ["pr", "view", String(opts.prId), "--json", "status,mergeCommitSha"],
    { encoding: "utf8", env: built.childEnv },
  );
  if (view.status === 0 && view.stdout) {
    try {
      const j = JSON.parse(view.stdout) as {
        status?: string;
        mergeCommitSha?: string;
      };
      if (j.status === "merged" && j.mergeCommitSha) {
        mergeCommit = j.mergeCommitSha;
      }
    } catch {
      /* ignore */
    }
  }

  return {
    ok: true,
    merged: true,
    prId: opts.prId,
    mergeCommit,
    detail: "MERGED via CURSOR_API_KEY merge-child path",
    authSourceSelected: built.authSourceSelected,
    unsetAuthTokenInChild: built.unsetAuthTokenInChild,
    parentEnvMutated: false,
    reasonCode: "MERGED",
  };
}

/**
 * Live Origin CLI PR handoff driver for ordinary AUTO merge.
 * createOrUpdatePr is intentionally not implemented here (ManagePullRequest path).
 */
export class OriginCliPrHandoffDriver implements PrHandoffDriver {
  name = "origin-cli-api-key-merge";
  allowAutoMerge = true;

  async createOrUpdatePr(_opts: {
    branch: string;
    title: string;
    body: string;
    base: string;
  }): Promise<{ prId: string; prUrl: string; created: boolean }> {
    throw new Error(
      "OriginCliPrHandoffDriver.createOrUpdatePr not used — create PRs via ManagePullRequest",
    );
  }

  async mergePr(opts: {
    prId: string;
  }): Promise<{ merged: boolean; mergeCommit: string | null; detail: string }> {
    // Auto-merge never bypasses Michael: the PR needs an APPROVED gate at its live head.
    const { guardPrMerge } = await import("@/lib/rick-discord-human-gate/merge-guard");
    const guard = await guardPrMerge({ prNumber: Number(opts.prId), repoDir: process.cwd() });
    if (!guard.ok) {
      return { merged: false, mergeCommit: null, detail: guard.reason };
    }
    const receipt = runOriginPrMergeAuthorized({ prId: opts.prId });
    if (mergeReceiptContainsSecrets(receipt)) {
      return {
        merged: false,
        mergeCommit: null,
        detail: "SECRET_LEAK_BLOCKED",
      };
    }
    return {
      merged: receipt.merged,
      mergeCommit: receipt.mergeCommit,
      detail: `${receipt.reasonCode}: ${receipt.detail}`,
    };
  }

  async checkMerged(opts: {
    prId: string;
  }): Promise<{
    merged: boolean;
    mergeCommit: string | null;
    conflict: boolean;
    upToDate: boolean;
    landedDiffHash: string | null;
  }> {
    const built = buildOriginMergeChildEnv();
    const view = spawnSync(
      "origin",
      ["pr", "view", String(opts.prId), "--json", "status,mergeCommitSha"],
      { encoding: "utf8", env: built.childEnv },
    );
    if (view.status !== 0 || !view.stdout) {
      return {
        merged: false,
        mergeCommit: null,
        conflict: false,
        upToDate: true,
        landedDiffHash: null,
      };
    }
    try {
      const j = JSON.parse(view.stdout) as {
        status?: string;
        mergeCommitSha?: string;
      };
      return {
        merged: j.status === "merged",
        mergeCommit: j.mergeCommitSha || null,
        conflict: false,
        upToDate: true,
        landedDiffHash: null,
      };
    } catch {
      return {
        merged: false,
        mergeCommit: null,
        conflict: false,
        upToDate: true,
        landedDiffHash: null,
      };
    }
  }
}

/**
 * Resolve the PR driver for automation wakes.
 * Ordinary auto-merge path uses Origin API-key child env when available.
 * Fixture mode / missing API key → FixturePrHandoffDriver (caller supplies).
 */
export function createOrdinaryOriginMergeDriver(): OriginCliPrHandoffDriver | null {
  if (!process.env.CURSOR_API_KEY) return null;
  return new OriginCliPrHandoffDriver();
}
