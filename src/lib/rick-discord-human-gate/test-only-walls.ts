/**
 * TEST_ONLY gate wall fields — fail closed. Never invent safe defaults.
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
    | "TEST_ONLY_WALLS_FAIL";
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
 * Require explicit non_production=true, merge_forbidden=true, authorizes_real_actions=false.
 * Meta may supply a field ONLY when the gate object has the property present as nullish
 * is NOT allowed — missing on gate fails even if meta has it. Prefer gate-first:
 * if gate has property use it; else if meta has property use it; else MISSING.
 */
export function requireExplicitTestOnlyWalls(
  gate: Record<string, unknown>,
  meta?: Record<string, unknown> | null,
): TestOnlyWallOk | TestOnlyWallFail {
  const read = (
    field: "non_production" | "merge_forbidden" | "authorizes_real_actions",
  ) => {
    if (Object.prototype.hasOwnProperty.call(gate, field)) {
      return parseExplicitBool(gate, field);
    }
    if (meta && Object.prototype.hasOwnProperty.call(meta, field)) {
      return parseExplicitBool(meta, field);
    }
    return {
      ok: false as const,
      reason: "TEST_ONLY_FIELD_MISSING" as const,
      field,
    };
  };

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
