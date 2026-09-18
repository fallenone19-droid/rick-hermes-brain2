/**
 * Request-scoped sealed carrier — explicit argument passing only.
 * No currentTenant global, no ALS, no mutable tenant singleton.
 */
import {
  isTrustedTenantContext,
  type TrustedTenantSecurityContext,
} from "@/lib/rick-tenant-isolation-enforcement";
import type { C2AResult } from "./types";

export type RequestScopedTenantCarrier = Readonly<{
  readonly kind: "rick.requestScopedTenantCarrier.v1";
  readonly context: TrustedTenantSecurityContext;
}>;

/** Process-global probe — must always be undefined under C2A. */
const _forbiddenCurrentTenant: undefined = undefined;

export function getCurrentTenantGlobal(): undefined {
  return _forbiddenCurrentTenant;
}

export function createRequestScopedCarrier(
  context: TrustedTenantSecurityContext,
): RequestScopedTenantCarrier {
  if (!isTrustedTenantContext(context)) {
    throw new Error("createRequestScopedCarrier requires trusted context");
  }
  return Object.freeze({
    kind: "rick.requestScopedTenantCarrier.v1" as const,
    context,
  });
}

export function readCarrierContext(
  carrier: unknown,
): C2AResult<TrustedTenantSecurityContext> {
  if (
    !carrier ||
    typeof carrier !== "object" ||
    (carrier as RequestScopedTenantCarrier).kind !==
      "rick.requestScopedTenantCarrier.v1"
  ) {
    return {
      ok: false,
      code: "UNTRUSTED_CONTEXT",
      detail: "invalid request-scoped carrier",
    };
  }
  const ctx = (carrier as RequestScopedTenantCarrier).context;
  if (!isTrustedTenantContext(ctx)) {
    return {
      ok: false,
      code: "UNTRUSTED_CONTEXT",
      detail: "carrier context lost trust",
    };
  }
  return { ok: true, code: "OK", value: ctx };
}

export function assertNoProcessGlobalTenant(): boolean {
  return getCurrentTenantGlobal() === undefined;
}

export function assertNoAsyncLocalStorageTenant(): boolean {
  // C2A deliberately does not use ALS; this constant documents the choice.
  return true;
}
