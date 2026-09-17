/**
 * TI-D2 mixed-version / compatibility design (synthetic/temp DBs only).
 */
import {
  CURRENT_SCHEMA_VERSION,
  TARGET_SCHEMA_VERSION,
  FORBIDDEN_DEFAULT_TENANT_ID,
} from "./schema-design";

export type SchemaPresence = {
  hasTenantIdColumn: boolean;
  hasTenantBindingStatusColumn: boolean;
  schemaVersion: number | null;
};

export type CompatibilityVerdict = {
  mode:
    | "OK_V2"
    | "OK_V3"
    | "OLD_READER_NEW_SCHEMA"
    | "NEW_READER_OLD_SCHEMA"
    | "PARTIAL_SCHEMA"
    | "VERSION_MISMATCH"
    | "UNKNOWN_BINDING_STATUS"
    | "MISSING_TENANT_COLUMNS";
  mtPolicy: "FAIL_CLOSED" | "SINGLE_OPERATOR_LEGACY_ONLY";
  defaultTenant: null;
  reason: string;
};

export function detectSchemaPresence(cols: string[]): SchemaPresence {
  const names = new Set(cols.map((c) => c.toLowerCase()));
  return {
    hasTenantIdColumn: names.has("tenant_id"),
    hasTenantBindingStatusColumn: names.has("tenant_binding_status"),
    schemaVersion: null,
  };
}

export function evaluateMixedVersion(args: {
  readerExpectsVersion: number;
  dbSchemaVersion: number | null;
  cols: string[];
  bindingStatus?: string | null;
}): CompatibilityVerdict {
  const presence = detectSchemaPresence(args.cols);
  const partial =
    presence.hasTenantIdColumn !== presence.hasTenantBindingStatusColumn;

  if (partial) {
    return {
      mode: "PARTIAL_SCHEMA",
      mtPolicy: "FAIL_CLOSED",
      defaultTenant: null,
      reason: "Partially-applied tenant schema — fail-closed for MT",
    };
  }

  if (
    args.bindingStatus != null &&
    ![
      "LEGACY_UNBOUND",
      "TENANT_BINDING_UNKNOWN",
      "BOUND",
      "QUARANTINED_LEGACY",
      "RECONCILE_REQUIRED",
    ].includes(args.bindingStatus)
  ) {
    return {
      mode: "UNKNOWN_BINDING_STATUS",
      mtPolicy: "FAIL_CLOSED",
      defaultTenant: null,
      reason: "Unknown binding status — fail-closed",
    };
  }

  if (!presence.hasTenantIdColumn && !presence.hasTenantBindingStatusColumn) {
    if (args.readerExpectsVersion >= TARGET_SCHEMA_VERSION) {
      return {
        mode: "NEW_READER_OLD_SCHEMA",
        mtPolicy: "FAIL_CLOSED",
        defaultTenant: null,
        reason:
          "New reader on old schema — missing tenant columns NEVER mean default tenant=rick",
      };
    }
    return {
      mode: "MISSING_TENANT_COLUMNS",
      mtPolicy: "FAIL_CLOSED",
      defaultTenant: null,
      reason: "Treat as LEGACY_UNBOUND; MT fail-closed",
    };
  }

  if (
    args.readerExpectsVersion < TARGET_SCHEMA_VERSION &&
    presence.hasTenantIdColumn
  ) {
    return {
      mode: "OLD_READER_NEW_SCHEMA",
      mtPolicy: "FAIL_CLOSED",
      defaultTenant: null,
      reason:
        "Old reader must ignore tenant columns safely; MT mode still fail-closed without proven bind",
    };
  }

  if (
    args.dbSchemaVersion != null &&
    args.dbSchemaVersion !== args.readerExpectsVersion &&
    !(
      args.dbSchemaVersion === CURRENT_SCHEMA_VERSION ||
      args.dbSchemaVersion === TARGET_SCHEMA_VERSION
    )
  ) {
    return {
      mode: "VERSION_MISMATCH",
      mtPolicy: "FAIL_CLOSED",
      defaultTenant: null,
      reason: "Schema version mismatch — fail-closed",
    };
  }

  if (args.dbSchemaVersion === TARGET_SCHEMA_VERSION) {
    return {
      mode: "OK_V3",
      mtPolicy: "FAIL_CLOSED",
      defaultTenant: null,
      reason: "v3 present; MT only for BOUND rows",
    };
  }

  return {
    mode: "OK_V2",
    mtPolicy: "FAIL_CLOSED",
    defaultTenant: null,
    reason: "v2 legacy; unbound",
  };
}

export function missingTenantColumnsMeanRick(): false {
  return false;
}

export function compatibilityDefaultTenant(): null {
  return null;
}

export function forbidsRickAsMissingColumnDefault(): boolean {
  return FORBIDDEN_DEFAULT_TENANT_ID === "rick";
}
