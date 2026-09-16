/**
 * Deterministic hashing helpers for mechanical closeout.
 */
import { createHash } from "node:crypto";

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableStringify(v)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(",")}}`;
}

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

export function hashDurableState(state: unknown): string {
  return sha256Hex(stableStringify(state));
}

export function hashPatch(patch: unknown): string {
  return sha256Hex(stableStringify(patch));
}

export function hashReviewCopy(copy: Record<string, unknown>): string {
  return sha256Hex(stableStringify(copy));
}
