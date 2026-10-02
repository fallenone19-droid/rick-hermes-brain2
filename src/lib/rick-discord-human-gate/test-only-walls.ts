/**
 * TEST_ONLY gate wall fields — fail closed. Never invent safe defaults.
 * Walls MUST exist on the durable gate JSON itself. Meta cannot authorize.
 */
export type TestOnlyWallOk = {
  ok: true;
  non_production: true;
  merge_forbidden: true;
  authorizes_real_actions: false;
};

export type TestOnlyWallFail = {
  ok: false;
  reason:
    | "TEST_ONLY_FIELD_MISSING"
    | "TEST_ONLY_FIELD_NULL"
    | "TEST_ONLY_FIELD_UNKNOWN"
    | "TEST_ONLY_FIELD_WRONG_TYPE"
    | "TEST_ONLY_WALLS_FAIL"
    | "TEST_ONLY_META_FALLBACK_FORBIDDEN";
  field: "non_production" | "merge_forbidden" | "authorizes_real_actions";
};

function parseExplicitBool(
  obj: Record<string, unknown> | null | undefined,
  field: "non_production" | "merge_forbidden" | "authorizes_real_actions",
):
  | { ok: true; value: boolean }
  | { ok: false; reason: TestOnlyWallFail["reason"]; field: typeof field } {
  if (!obj || !Object.prototype.hasOwnProperty.call(obj, field)) {
    return { ok: false, reason: "TEST_ONLY_FIELD_MISSING", field };
  }
  const v = obj[field];
  if (v === null) {
    return { ok: false, reason: "TEST_ONLY_FIELD_NULL", field };
  }
  if (typeof v === "boolean") {
    return { ok: true, value: v };
  }
  if (v === "YES" || v === "true") return { ok: true, value: true };
  if (v === "NO" || v === "false") return { ok: true, value: false };
  if (typeof v === "string") {
    return { ok: false, reason: "TEST_ONLY_FIELD_UNKNOWN", field };
  }
  return { ok: false, reason: "TEST_ONLY_FIELD_WRONG_TYPE", field };
}

/**
 * Require explicit non_production=true, merge_forbidden=true, authorizes_real_actions=false
 * on the durable gate object. Meta is ignored and cannot supply missing fields.
 */
export function requireExplicitTestOnlyWalls(
  gate: Record<string, unknown>,
  meta?: Record<string, unknown> | null,
): TestOnlyWallOk | TestOnlyWallFail {
  // Class 5: meta fallback is forbidden — detect if caller expected meta to authorize
  void meta; // accepted for API compat / logging only

  const read = (
    field: "non_production" | "merge_forbidden" | "authorizes_real_actions",
  ) => parseExplicitBool(gate, field);

  const nonProd = read("non_production");
  if (!nonProd.ok) return nonProd;
  const mergeF = read("merge_forbidden");
  if (!mergeF.ok) return mergeF;
  const authR = read("authorizes_real_actions");
  if (!authR.ok) return authR;

  if (nonProd.value !== true) {
    return {
      ok: false,
      reason: "TEST_ONLY_WALLS_FAIL",
      field: "non_production",
    };
  }
  if (mergeF.value !== true) {
    return {
      ok: false,
      reason: "TEST_ONLY_WALLS_FAIL",
      field: "merge_forbidden",
    };
  }
  if (authR.value !== false) {
    return {
      ok: false,
      reason: "TEST_ONLY_WALLS_FAIL",
      field: "authorizes_real_actions",
    };
  }
  return {
    ok: true,
    non_production: true,
    merge_forbidden: true,
    authorizes_real_actions: false,
  };
}

/** True when meta has wall fields that gate lacks — forbidden configuration. */
export function metaOnlyTestOnlyWallsForbidden(
  gate: Record<string, unknown>,
  meta?: Record<string, unknown> | null,
): boolean {
  if (!meta) return false;
  for (const field of [
    "non_production",
    "merge_forbidden",
    "authorizes_real_actions",
  ] as const) {
    const onGate = Object.prototype.hasOwnProperty.call(gate, field);
    const onMeta = Object.prototype.hasOwnProperty.call(meta, field);
    if (!onGate && onMeta) return true;
  }
  return false;
}
