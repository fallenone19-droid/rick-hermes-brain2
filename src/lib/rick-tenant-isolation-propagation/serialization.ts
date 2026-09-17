/**
 * Serialization trust boundary — JSON never preserves WeakSet seal.
 */
import {
  castToTrustedContext,
  deserializeContextJson,
  isTrustedTenantContext,
  type TrustedTenantSecurityContext,
} from "@/lib/rick-tenant-isolation-enforcement";
import type { C2AResult } from "./types";

export function serializeContextForTransport(
  ctx: TrustedTenantSecurityContext,
): string {
  if (!isTrustedTenantContext(ctx)) {
    throw new Error("serialize requires trusted context");
  }
  // Strip brand intentionally — receivers must revalidate.
  const { __brand: _b, ...rest } = ctx as TrustedTenantSecurityContext & {
    __brand?: string;
  };
  void _b;
  return JSON.stringify(rest);
}

export function loadSerializedContext(json: string): C2AResult<never> {
  const r = deserializeContextJson(json);
  if (r.ok) {
    // C1 guarantees this never happens; fail closed if it does.
    return {
      ok: false,
      code: "DESERIALIZED_UNTRUSTED",
      detail: "unexpected trusted result from deserialize",
    };
  }
  return {
    ok: false,
    code: "DESERIALIZED_UNTRUSTED",
    detail: r.detail,
  };
}

export function castPayloadToTrusted(value: unknown): C2AResult<never> {
  const r = castToTrustedContext(value);
  if (r.ok) {
    return {
      ok: false,
      code: "CAST_REJECTED",
      detail: "unexpected cast success for plain payload",
    };
  }
  return { ok: false, code: "CAST_REJECTED", detail: r.detail };
}

export function jsonCannotMintAuthoritativeContext(json: string): boolean {
  return !loadSerializedContext(json).ok;
}
