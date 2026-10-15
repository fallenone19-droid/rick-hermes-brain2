import assert from "node:assert/strict";
import { assertProductionAssetLibrary, validateAssetLibrary } from "../src/lib/rick-asset-library/validate.ts";
import {
  buildSelfMadePageAssets,
  createEmptyAssetLibrary,
  withAssets,
} from "../src/lib/rick-asset-library/library.ts";
import { scanTextForCopyrightedFranchise } from "../src/lib/rick-asset-library/copyright-watch.ts";
import { runTrademarkScreen } from "../src/lib/rick-asset-library/trademark.ts";

const blocked = scanTextForCopyrightedFranchise("Official Pokemon coloring pages");
assert.equal(blocked.status, "BLOCKED");
assert.ok(blocked.matchedTerms.includes("pokemon"));

const tm = runTrademarkScreen({ title: "Bluey Counting Pack" });
assert.equal(tm.status, "BLOCKED");

const lib = withAssets(
  createEmptyAssetLibrary({ productId: "smoke_prod" }),
  buildSelfMadePageAssets([
    { relPath: "pages/001.svg", kind: "tracing" },
    { relPath: "pages/002.svg", kind: "maze" },
  ]),
);
assert.equal(validateAssetLibrary(lib).ok, true);
assertProductionAssetLibrary(lib);

console.log("RICK_ASSET_LIBRARY_SMOKE=PASS");
