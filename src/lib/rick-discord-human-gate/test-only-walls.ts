/**
 * TEST_ONLY gate wall fields — fail closed. Strict JSON booleans only.
 * Strings ("true","YES",…) and numbers are WRONG_TYPE. Meta cannot authorize.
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
    | "TEST_ONLY_FIELD_WRONG_TYPE"
    | "TEST_ONLY_WALLS_FAIL";
  field: "non_production" | "merge_forbidden" | "authorizes_real_actions";
};

function parseStrictBool(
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
  // Strings / numbers / other → WRONG_TYPE (no YES/NO/"true" coercion)
  return { ok: false, reason: "TEST_ONLY_FIELD_WRONG_TYPE", field };
}

export function requireExplicitTestOnlyWalls(
  gate: Record<string, unknown>,
  meta?: Record<string, unknown> | null,
): TestOnlyWallOk | TestOnlyWallFail {
  void meta; // API compat only — meta never authorizes

  const nonProd = parseStrictBool(gate, "non_production");
  if (!nonProd.ok) return nonProd;
  const mergeF = parseStrictBool(gate, "merge_forbidden");
  if (!mergeF.ok) return mergeF;
  const authR = parseStrictBool(gate, "authorizes_real_actions");
  if (!authR.ok) return authR;

  if (nonProd.value !== true) {
    return { ok: false, reason: "TEST_ONLY_WALLS_FAIL", field: "non_production" };
  }
  if (mergeF.value !== true) {
    return { ok: false, reason: "TEST_ONLY_WALLS_FAIL", field: "merge_forbidden" };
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
