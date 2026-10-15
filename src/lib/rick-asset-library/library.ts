import { randomBytes } from "node:crypto";
import {
  ASSET_LIBRARY_SCHEMA,
  type AssetKind,
  type AssetLibrary,
  type AssetProvenance,
  type AssetRecord,
} from "./contracts";

export function newAssetId(prefix = "ast"): string {
  return `${prefix}_${randomBytes(8).toString("hex")}`;
}

export function createAssetRecord(opts: {
  kind: AssetKind;
  provenance: AssetProvenance;
  displayName: string;
  relPath?: string | null;
  licenseProofRelPath?: string | null;
  sourceUrl?: string | null;
  licenseName?: string | null;
  notes?: string | null;
  now?: Date;
  assetId?: string;
}): AssetRecord {
  return {
    assetId: opts.assetId ?? newAssetId(),
    kind: opts.kind,
    provenance: opts.provenance,
    displayName: opts.displayName,
    relPath: opts.relPath ?? null,
    licenseProofRelPath: opts.licenseProofRelPath ?? null,
    sourceUrl: opts.sourceUrl ?? null,
    licenseName: opts.licenseName ?? null,
    notes: opts.notes ?? null,
    recordedAt: (opts.now ?? new Date()).toISOString(),
  };
}

export function createEmptyAssetLibrary(opts: {
  productId: string;
  now?: Date;
}): AssetLibrary {
  const now = opts.now ?? new Date();
  return {
    schemaVersion: 1,
    schema: ASSET_LIBRARY_SCHEMA,
    productId: opts.productId,
    roadmapGoal: "only-licensed-or-self-made-assets",
    assets: [],
    updatedAt: now.toISOString(),
  };
}

export function withAssets(
  library: AssetLibrary,
  assets: AssetRecord[],
  now?: Date,
): AssetLibrary {
  return {
    ...library,
    assets: [...assets],
    updatedAt: (now ?? new Date()).toISOString(),
  };
}

/** Procedural SVG/PDF pages count as self-made assets in the library. */
export function buildSelfMadePageAssets(
  pages: { relPath: string; kind?: string }[],
  opts?: { now?: Date },
): AssetRecord[] {
  return pages.map((p, i) =>
    createAssetRecord({
      kind: "image",
      provenance: "self_made",
      displayName: p.kind
        ? `Procedural page (${p.kind})`
        : `Procedural page ${i + 1}`,
      relPath: p.relPath,
      notes: "Generated in-repo; no external stock or generative cloud art.",
      now: opts?.now,
    }),
  );
}

export function buildSelfMadeFontAsset(opts: {
  displayName: string;
  licenseProofRelPath?: string | null;
  licenseName?: string | null;
  provenance?: "self_made" | "licensed";
  now?: Date;
}): AssetRecord {
  const provenance = opts.provenance ?? "self_made";
  return createAssetRecord({
    kind: "font",
    provenance,
    displayName: opts.displayName,
    licenseProofRelPath: opts.licenseProofRelPath ?? null,
    licenseName: opts.licenseName ?? null,
    notes:
      provenance === "self_made"
        ? "System or bundled open font used in procedural layout."
        : "Font licence on file in proof/.",
    now: opts.now,
  });
}
