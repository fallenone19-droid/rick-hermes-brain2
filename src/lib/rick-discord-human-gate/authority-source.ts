/**
 * Live vs test-only authoritative PR metadata.
 *
 * LIVE entrypoints MUST require source="origin-pr-view".
 * source="test-fixture" is ONLY accepted through explicit test-only injection
 * (executionMode: "test") — never through live autonomous workflow fields.
 */
export type LiveAuthoritativePrMetadata = {
  prNumber: number;
  baseRef: string;
  /** Current PR base SHA from provider — EXACTLY 40 hex. */
  baseSha: string;
  /** Current remote PR head — EXACTLY 40 hex. */
  remoteHead: string;
  /** Optional branch name from provider (for git fetch before COMPLETE). */
  headRef?: string | null;
  source: "origin-pr-view";
};

export type TestFixtureAuthoritativePrMetadata = {
  prNumber: number;
  baseRef: string;
  baseSha: string;
  remoteHead: string;
  source: "test-fixture";
};

export type AuthoritativePrMetadata =
  | LiveAuthoritativePrMetadata
  | TestFixtureAuthoritativePrMetadata;

export type TestOnlyAuthorityInjection = {
  /** Hard marker — live paths must reject objects lacking this. */
  __rickTestOnlyAuthority: true;
  authoritative: TestFixtureAuthoritativePrMetadata;
};

const FULL_SHA = /^[0-9a-f]{40}$/;

export function assertFullSha40(
  value: string | null | undefined,
  reason: string,
): string {
  const v = (value || "").trim().toLowerCase();
  if (!FULL_SHA.test(v)) {
    throw new Error(`${reason}:${value || "(empty)"}`);
  }
  return v;
}

export function isTestOnlyAuthorityInjection(
  v: unknown,
): v is TestOnlyAuthorityInjection {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  if (o.__rickTestOnlyAuthority !== true) return false;
  const auth = o.authoritative as AuthoritativePrMetadata | undefined;
  return Boolean(auth && auth.source === "test-fixture");
}

/** Live path: reject test-fixture and require origin-pr-view + full SHAs. */
export function requireLiveAuthoritativeMetadata(
  meta: AuthoritativePrMetadata,
): LiveAuthoritativePrMetadata {
  if (meta.source === "test-fixture") {
    throw new Error(
      "LIVE_AUTHORITY_REJECTS_TEST_FIXTURE:source=test-fixture forbidden on live path",
    );
  }
  if (meta.source !== "origin-pr-view") {
    throw new Error(
      `LIVE_AUTHORITY_SOURCE_REQUIRED:expected origin-pr-view got ${String((meta as { source?: string }).source)}`,
    );
  }
  return {
    prNumber: meta.prNumber,
    baseRef: meta.baseRef,
    baseSha: assertFullSha40(meta.baseSha, "AUTHORITATIVE_BASE_SHA_UNRESOLVED"),
    remoteHead: assertFullSha40(
      meta.remoteHead,
      "AUTHORITATIVE_REMOTE_HEAD_UNRESOLVED",
    ),
    headRef: meta.headRef ?? null,
    source: "origin-pr-view",
  };
}

/** Test-only path: accept fixture only via explicit injection marker. */
export function requireTestOnlyAuthoritativeMetadata(
  injection: TestOnlyAuthorityInjection | undefined,
): TestFixtureAuthoritativePrMetadata {
  if (!isTestOnlyAuthorityInjection(injection)) {
    throw new Error(
      "TEST_ONLY_AUTHORITY_INJECTION_REQUIRED:missing __rickTestOnlyAuthority",
    );
  }
  const meta = injection.authoritative;
  if (meta.source !== "test-fixture") {
    throw new Error("TEST_ONLY_AUTHORITY_MUST_BE_FIXTURE");
  }
  return {
    prNumber: meta.prNumber,
    baseRef: meta.baseRef,
    baseSha: assertFullSha40(meta.baseSha, "AUTHORITATIVE_BASE_SHA_UNRESOLVED"),
    remoteHead: assertFullSha40(
      meta.remoteHead,
      "AUTHORITATIVE_REMOTE_HEAD_UNRESOLVED",
    ),
    source: "test-fixture",
  };
}

export function normalizeAuthoritativeMetadata(
  meta: AuthoritativePrMetadata,
): AuthoritativePrMetadata {
  const baseSha = assertFullSha40(
    meta.baseSha,
    "AUTHORITATIVE_BASE_SHA_UNRESOLVED",
  );
  const remoteHead = assertFullSha40(
    meta.remoteHead,
    "AUTHORITATIVE_REMOTE_HEAD_UNRESOLVED",
  );
  if (meta.source === "origin-pr-view") {
    return {
      prNumber: meta.prNumber,
      baseRef: meta.baseRef,
      baseSha,
      remoteHead,
      headRef: meta.headRef ?? null,
      source: "origin-pr-view",
    };
  }
  if (meta.source === "test-fixture") {
    return {
      prNumber: meta.prNumber,
      baseRef: meta.baseRef,
      baseSha,
      remoteHead,
      source: "test-fixture",
    };
  }
  throw new Error("AUTHORITATIVE_SOURCE_UNKNOWN");
}
