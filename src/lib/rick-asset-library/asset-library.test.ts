import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assertProductionAssetLibrary,
  buildSelfMadePageAssets,
  createAssetRecord,
  createEmptyAssetLibrary,
  scanTextForCopyrightedFranchise,
  validateAssetLibrary,
  withAssets,
} from "./index";
import { runTrademarkScreen } from "./trademark";

test("copyright watch blocks franchise terms", () => {
  const blocked = scanTextForCopyrightedFranchise("Mickey Mouse Party Pack");
  assert.equal(blocked.status, "BLOCKED");
  assert.ok(blocked.matchedTerms.includes("mickey mouse"));
});

test("trademark screen delegates to copyright watch", () => {
  const blocked = runTrademarkScreen({ title: "Disney Puzzle Book" });
  assert.equal(blocked.status, "BLOCKED");
});

test("self-made procedural assets validate", () => {
  const lib = withAssets(
    createEmptyAssetLibrary({ productId: "prod_test" }),
    buildSelfMadePageAssets([{ relPath: "pages/a.svg", kind: "maze" }]),
  );
  const v = validateAssetLibrary(lib);
  assert.equal(v.ok, true);
  assertProductionAssetLibrary(lib);
});

test("licensed asset without proof fails validation", () => {
  const lib = withAssets(
    createEmptyAssetLibrary({ productId: "prod_x" }),
    [
      createAssetRecord({
        kind: "font",
        provenance: "licensed",
        displayName: "Example Serif",
      }),
    ],
  );
  const v = validateAssetLibrary(lib);
  assert.equal(v.ok, false);
  assert.ok(v.issues.some((i) => i.code === "license_proof_missing"));
});

test("fixture provenance blocked for production", () => {
  const lib = withAssets(
    createEmptyAssetLibrary({ productId: "prod_y" }),
    [
      createAssetRecord({
        kind: "image",
        provenance: "fixture",
        displayName: "Placeholder",
      }),
    ],
  );
  assert.throws(() => assertProductionAssetLibrary(lib));
});
