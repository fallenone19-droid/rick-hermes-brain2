import { createHash } from "node:crypto";

export type SeededRng = () => number;

export function seededRng(seed: string): SeededRng {
  let state = createHash("sha256").update(seed).digest();
  let idx = 0;
  return () => {
    if (idx >= state.length) {
      state = createHash("sha256").update(state).digest();
      idx = 0;
    }
    // Keep in [0, 1) so Math.floor(rng() * n) never returns n.
    return (state[idx++]! & 0xff) / 256;
  };
}

/** Fisher-Yates shuffle (returns a new array). */
export function shuffled<T>(items: readonly T[], rng: SeededRng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export type Verification = { ok: boolean; checks: { id: string; pass: boolean; detail: string }[] };

export function verification(checks: Verification["checks"]): Verification {
  return { ok: checks.every((c) => c.pass), checks };
}
