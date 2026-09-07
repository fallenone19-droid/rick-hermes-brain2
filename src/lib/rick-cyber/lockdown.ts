/**
 * Security lockdown / incident response states — Stage 3.
 * Does NOT auto-shut host networking. Bounded emergency mode only.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { join } from "node:path";

export type IncidentLevel =
  | "NORMAL"
  | "ELEVATED"
  | "LOCKDOWN_RECOMMENDED"
  | "LOCKDOWN";

export type LockdownEffects = {
  denyExternalToolExecution: boolean;
  denyProviderEgress: boolean;
  denyConsequentialActions: boolean;
  retainLocalReadOnlyDiagnostics: boolean;
};

export type LockdownState = {
  level: IncidentLevel;
  enteredAt: string | null;
  reason: string | null;
  approvedBy: string | null;
  effects: LockdownEffects;
};

const DEFAULT_EFFECTS: LockdownEffects = {
  denyExternalToolExecution: false,
  denyProviderEgress: false,
  denyConsequentialActions: false,
  retainLocalReadOnlyDiagnostics: true,
};

const LOCKDOWN_EFFECTS: LockdownEffects = {
  denyExternalToolExecution: true,
  denyProviderEgress: true,
  denyConsequentialActions: true,
  retainLocalReadOnlyDiagnostics: true,
};

function statePath(): string {
  return join(process.cwd(), ".hermes", "memory", "rick-security-lockdown.json");
}

function ensureDir(p: string): void {
  const dir = join(p, "..");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
}

export function defaultLockdownState(): LockdownState {
  return {
    level: "NORMAL",
    enteredAt: null,
    reason: null,
    approvedBy: null,
    effects: { ...DEFAULT_EFFECTS },
  };
}

export function loadLockdownState(): LockdownState {
  const p = statePath();
  if (!existsSync(p)) return defaultLockdownState();
  try {
    const raw = JSON.parse(readFileSync(p, "utf8")) as LockdownState;
    return {
      ...defaultLockdownState(),
      ...raw,
      effects: { ...DEFAULT_EFFECTS, ...(raw.effects ?? {}) },
    };
  } catch {
    return defaultLockdownState();
  }
}

export function saveLockdownState(state: LockdownState): void {
  const p = statePath();
  ensureDir(p);
  writeFileSync(p, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
  try {
    chmodSync(p, 0o600);
  } catch {
    /* ignore */
  }
}

/**
 * Enter lockdown. Requires explicit approval identity — models cannot freely trigger.
 */
export function enterLockdown(opts: {
  approvedBy: string;
  reason: string;
  level?: "LOCKDOWN" | "LOCKDOWN_RECOMMENDED" | "ELEVATED";
}): { ok: boolean; state: LockdownState; error?: string } {
  const approvedBy = (opts.approvedBy || "").trim();
  if (!approvedBy || approvedBy.toLowerCase() === "model" || approvedBy.toLowerCase() === "agent") {
    return {
      ok: false,
      state: loadLockdownState(),
      error: "LOCKDOWN_APPROVAL_REQUIRED — model/agent cannot enter lockdown freely",
    };
  }

  const level = opts.level ?? "LOCKDOWN";
  const state: LockdownState = {
    level,
    enteredAt: new Date().toISOString(),
    reason: opts.reason,
    approvedBy,
    effects:
      level === "LOCKDOWN"
        ? { ...LOCKDOWN_EFFECTS }
        : level === "LOCKDOWN_RECOMMENDED"
          ? {
              ...DEFAULT_EFFECTS,
              denyConsequentialActions: true,
              denyProviderEgress: true,
            }
          : {
              ...DEFAULT_EFFECTS,
              denyConsequentialActions: true,
            },
  };
  saveLockdownState(state);
  return { ok: true, state };
}

export function exitLockdown(opts: { approvedBy: string }): {
  ok: boolean;
  state: LockdownState;
  error?: string;
} {
  const approvedBy = (opts.approvedBy || "").trim();
  if (!approvedBy || approvedBy.toLowerCase() === "model") {
    return {
      ok: false,
      state: loadLockdownState(),
      error: "LOCKDOWN_EXIT_APPROVAL_REQUIRED",
    };
  }
  const state = defaultLockdownState();
  saveLockdownState(state);
  return { ok: true, state };
}

export function recommendIncidentLevel(criticalCount: number, highCount: number): IncidentLevel {
  if (criticalCount > 0) return "LOCKDOWN_RECOMMENDED";
  if (highCount >= 3) return "ELEVATED";
  if (highCount >= 1) return "ELEVATED";
  return "NORMAL";
}

export function isLockdownActive(state = loadLockdownState()): boolean {
  return state.level === "LOCKDOWN";
}

export function lockdownBlocksProviderEgress(state = loadLockdownState()): boolean {
  return state.effects.denyProviderEgress === true;
}

export function lockdownBlocksConsequential(state = loadLockdownState()): boolean {
  return state.effects.denyConsequentialActions === true;
}
