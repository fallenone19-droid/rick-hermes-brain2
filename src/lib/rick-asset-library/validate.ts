import type {
  AssetLibrary,
  AssetLibraryValidation,
  AssetLibraryValidationIssue,
  AssetProvenance,
  AssetRecord,
} from "./contracts";
import { scanTextForCopyrightedFranchise } from "./copyright-watch";
import { classifyLicense } from "./license-policy";

const ALLOWED_PROVENANCE: ReadonlySet<AssetProvenance> = new Set([
  "self_made",
  "licensed",
  "client_owned",
]);

export function isAllowedProductionProvenance(
  provenance: AssetProvenance,
  allowFixture = false,
): boolean {
  if (provenance === "fixture") return allowFixture;
  return ALLOWED_PROVENANCE.has(provenance);
}

function issue(
  code: string,
  message: string,
  assetId?: string,
): AssetLibraryValidationIssue {
  return { code, message, assetId };
}

export function validateAssetRecord(
  record: AssetRecord,
  opts?: { allowFixture?: boolean },
): AssetLibraryValidationIssue[] {
  const issues: AssetLibraryValidationIssue[] = [];
  const allowFixture = opts?.allowFixture ?? false;

  if (!record.assetId?.trim()) {
    issues.push(issue("missing_asset_id", "assetId is required"));
  }
  if (!record.displayName?.trim()) {
    issues.push(
      issue("missing_display_name", "displayName is required", record.assetId),
    );
  }
  if (!isAllowedProductionProvenance(record.provenance, allowFixture)) {
    issues.push(
      issue(
        "provenance_not_allowed",
        `provenance ${record.provenance} is not allowed for production`,
        record.assetId,
      ),
    );
  }
  if (record.provenance === "licensed" || record.provenance === "client_owned") {
    if (!record.licenseProofRelPath?.trim() && !record.licenseName?.trim()) {
      issues.push(
        issue(
          "license_proof_missing",
          "licensed/client_owned assets need licenseProofRelPath or licenseName",
          record.assetId,
        ),
      );
    }
  }
  // Open-source license rule: software and models must carry a positively allowed license (weights checked on their own);
  // any other kind is refused only when its license is known to be copyleft, non-commercial or capped.
  const strict = record.kind === "software" || record.kind === "model";
  const checks: Array<[string, string | null | undefined]> = [["license", record.licenseName]];
  if (record.kind === "model") checks.push(["weights license", record.weightsLicenseName]);
  for (const [label, value] of checks) {
    const verdict = classifyLicense(value);
    if (verdict === "disallowed") {
      issues.push(issue("license_not_allowed", `${label} "${value}" is not allowed (only MIT, Apache-2.0, BSD, ISC and similar)`, record.assetId));
    } else if (verdict === "allowed_unmodified" && record.modifiedByUs !== false) {
      issues.push(issue("license_unmodified_required", `${label} "${value}" is allowed only when used unmodified; set modifiedByUs=false`, record.assetId));
    } else if (strict && verdict === "unknown") {
      issues.push(issue("license_unknown", `${label} ${value ? `"${value}" is not recognised` : "is missing"}; an unknown license is not allowed`, record.assetId));
    }
  }
  const franchise = scanTextForCopyrightedFranchise(
    record.displayName,
    record.notes,
  );
  if (franchise.status === "BLOCKED") {
    issues.push(
      issue(
        "copyright_franchise_blocked",
        `display name matches watch terms: ${franchise.matchedTerms.join(", ")}`,
        record.assetId,
      ),
    );
  }
  return issues;
}

export function validateAssetLibrary(
  library: AssetLibrary,
  opts?: { allowFixture?: boolean; minAssets?: number },
): AssetLibraryValidation {
  const issues: AssetLibraryValidationIssue[] = [];
  const minAssets = opts?.minAssets ?? 1;

  if (library.schema !== "rick_asset_library_v1") {
    issues.push(issue("bad_schema", `unexpected schema ${String(library.schema)}`));
  }
  if (!library.productId?.trim()) {
    issues.push(issue("missing_product_id", "productId is required"));
  }
  if (!Array.isArray(library.assets)) {
    issues.push(issue("assets_not_array", "assets must be an array"));
    return { ok: false, issues };
  }
  if (library.assets.length < minAssets) {
    issues.push(
      issue(
        "too_few_assets",
        `expected at least ${minAssets} asset record(s), got ${library.assets.length}`,
      ),
    );
  }
  const seen = new Set<string>();
  for (const asset of library.assets) {
    if (seen.has(asset.assetId)) {
      issues.push(
        issue("duplicate_asset_id", `duplicate assetId ${asset.assetId}`, asset.assetId),
      );
    }
    seen.add(asset.assetId);
    issues.push(...validateAssetRecord(asset, opts));
  }
  return { ok: issues.length === 0, issues };
}

export function assertProductionAssetLibrary(
  library: AssetLibrary,
  opts?: { allowFixture?: boolean; minAssets?: number },
): void {
  const result = validateAssetLibrary(library, opts);
  if (!result.ok) {
    const first = result.issues[0];
    throw new Error(
      `ASSET_LIBRARY_BLOCKED: ${first?.code ?? "invalid"} — ${first?.message ?? "validation failed"}`,
    );
  }
}
