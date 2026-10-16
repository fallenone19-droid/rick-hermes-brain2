/**
 * Asset library — track licensed or self-made assets; block unlicensed/copyrighted use.
 * Aligns with Goals: only licensed or self-made assets; no copyrighted characters, music, fonts, or art.
 */

export const ASSET_LIBRARY_SCHEMA = "rick_asset_library_v1" as const;

export type AssetKind =
  | "font"
  | "image"
  | "music"
  | "video"
  | "character"
  | "clip_art"
  | "mockup"
  | "software"
  | "model"
  | "other";

/** How we obtained the right to use the asset in a product. */
export type AssetProvenance =
  | "self_made"
  | "licensed"
  | "client_owned"
  | "fixture";

export type AssetRecord = {
  assetId: string;
  kind: AssetKind;
  provenance: AssetProvenance;
  /** Human label (font family, file name, track title). */
  displayName: string;
  /** Relative path inside the product folder, when the bytes live in the package. */
  relPath?: string | null;
  /** Path to licence PDF/text in proof/ for licensed or client-owned items. */
  licenseProofRelPath?: string | null;
  sourceUrl?: string | null;
  licenseName?: string | null;
  /** Models only: the license of the weights, checked separately from the code. */
  weightsLicenseName?: string | null;
  /** Software/models: false when we use the package exactly as published. MPL-2.0 is accepted only with modifiedByUs=false. */
  modifiedByUs?: boolean | null;
  notes?: string | null;
  recordedAt: string;
};

export type AssetLibrary = {
  schemaVersion: 1;
  schema: typeof ASSET_LIBRARY_SCHEMA;
  productId: string;
  roadmapGoal: "only-licensed-or-self-made-assets";
  assets: AssetRecord[];
  updatedAt: string;
};

export type AssetLibraryValidationIssue = {
  code: string;
  message: string;
  assetId?: string;
};

export type AssetLibraryValidation = {
  ok: boolean;
  issues: AssetLibraryValidationIssue[];
};

export type CopyrightFranchiseScan = {
  status: "PASS" | "BLOCKED" | "REVIEW_REQUIRED";
  matchedTerms: string[];
  note: string;
};
