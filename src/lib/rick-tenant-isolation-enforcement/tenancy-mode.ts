/**
 * Tenancy mode resolution — fail closed; never self-enable MT.
 */
import type { TenancyMode } from "./types";

export const DEFAULT_TENANCY_MODE: TenancyMode = "SINGLE_OPERATOR";

/**
 * Trusted internal mode source. Only this module may hold the brand.
 * Production MT flip requires separate human authorization (not C1 scope).
 */
const MODE_AUTHORITY_TOKEN = Object.freeze({
  brand: "rick.tenancyModeAuthority.v1" as const,
});

export type TenancyModeAuthority = typeof MODE_AUTHORITY_TOKEN;

export function getTenancyModeAuthority(): TenancyModeAuthority {
  return MODE_AUTHORITY_TOKEN;
}

function assertModeAuthority(
  token: unknown,
): asserts token is TenancyModeAuthority {
  if (token !== MODE_AUTHORITY_TOKEN) {
    throw new Error("tenancy_mode_authority_required");
  }
}

/** Process default remains SINGLE_OPERATOR. Never mutated by callers. */
let trustedMode: TenancyMode = DEFAULT_TENANCY_MODE;

/**
 * Resolve current tenancy mode. Always defaults to SINGLE_OPERATOR.
 * Does not read caller-controlled env to enable MT.
 */
export function resolveTenancyMode(): TenancyMode {
  return trustedMode;
}

/**
 * Parse a mode token. Unknown → null (fail closed at call site).
 * Does NOT grant MT authority by itself.
 */
export function parseTenancyModeToken(
  raw: unknown,
): TenancyMode | null {
  if (typeof raw !== "string") return null;
  const t = raw.trim();
  if (t === "SINGLE_OPERATOR") return "SINGLE_OPERATOR";
  if (t === "MULTI_TENANT_ENFORCEMENT") return "MULTI_TENANT_ENFORCEMENT";
  return null;
}

/**
 * Config / env string alone cannot grant MT authority.
 * Even if process.env contains MULTI_TENANT_ENFORCEMENT, this returns false
 * unless trusted authority explicitly set mode (which C1 never does for prod).
 */
export function configStringGrantsMultiTenantAuthority(
  configValue: unknown,
): boolean {
  void configValue;
  return false;
}

/**
 * Caller-controlled input cannot enable MT mode.
 */
export function callerCanEnableMultiTenantMode(
  _callerInput: unknown,
): boolean {
  return false;
}

/**
 * Environment variable cannot automatically enable MT mode.
 */
export function environmentEnablesMultiTenantMode(): boolean {
  const envVal =
    typeof process !== "undefined"
      ? process.env?.RICK_TENANCY_MODE ??
        process.env?.TENANCY_MODE ??
        process.env?.MULTI_TENANT_ENFORCEMENT
      : undefined;
  if (!envVal) return false;
  // Even if set, C1 refuses automatic enable.
  return false;
}

/**
 * Trusted internal setter — ONLY for deterministic tests via authority token.
 * Production C1 never calls this for MULTI_TENANT_ENFORCEMENT.
 */
export function setTenancyModeForTests(
  authority: TenancyModeAuthority,
  mode: TenancyMode,
): void {
  assertModeAuthority(authority);
  const parsed = parseTenancyModeToken(mode);
  if (!parsed) throw new Error("TENANCY_MODE_INVALID");
  trustedMode = parsed;
}

export function resetTenancyModeForTests(authority: TenancyModeAuthority): void {
  assertModeAuthority(authority);
  trustedMode = DEFAULT_TENANCY_MODE;
}

export function isValidTenancyMode(raw: unknown): raw is TenancyMode {
  return parseTenancyModeToken(raw) !== null;
}
