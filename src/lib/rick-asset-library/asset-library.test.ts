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

import { classifyLicense } from "./license-policy";
import { validateAssetRecord } from "./validate";

test("license rule: only MIT/Apache/BSD/ISC-style licenses are allowed; copyleft, non-commercial, capped and unknown are not", () => {
  for (const ok of ["MIT", "Apache-2.0", "Apache License 2.0", "BSD-3-Clause", "BSD", "ISC", "Zlib", "Unlicense", "CC0-1.0", "(MIT OR Apache-2.0)", "(Apache-2.0 AND MIT)", "(MPL-2.0 OR Apache-2.0)", "BlueOak-1.0.0"]) {
    assert.equal(classifyLicense(ok), "allowed", ok);
  }
  for (const bad of ["GPL-2.0-or-later", "GPL-3.0", "LGPL-2.1", "AGPL-3.0", "CC-BY-NC-4.0", "Non-commercial research only", "LTX-2 community license", "Llama 3 Community License", "Gemma Terms", "BUSL-1.1", "SSPL-1.0", "Sustainable Use License (fair-code)", "MPL-1.1", "Standard 'no charge' license revenue cap"]) {
    assert.equal(classifyLicense(bad), "disallowed", bad);
  }
  for (const unknown of ["", null, "SEE LICENSE IN LICENSE.md", "Proprietary"]) {
    assert.equal(classifyLicense(unknown as string), "unknown", String(unknown));
  }
});

test("software and models need an allowed license (weights separately); other kinds are refused only for known-bad licenses", () => {
  const base = { assetId: "a1", provenance: "licensed" as const, displayName: "tool", recordedAt: "2026-10-16T00:00:00Z" };
  const codes = (r: object) => validateAssetRecord({ ...base, ...r } as never).map((i) => i.code);
  assert.deepEqual(codes({ kind: "software", licenseName: "MIT" }), []);
  assert.deepEqual(codes({ kind: "software", licenseName: "AGPL-3.0" }), ["license_not_allowed"]);
  assert.deepEqual(codes({ kind: "software", licenseName: "SEE LICENSE IN LICENSE.md" }), ["license_unknown"]);
  assert.deepEqual(codes({ kind: "model", licenseName: "Apache-2.0", weightsLicenseName: "Apache-2.0" }), []);
  assert.deepEqual(codes({ kind: "model", licenseName: "Apache-2.0", weightsLicenseName: "LTX-2 community license" }), ["license_not_allowed"]);
  assert.deepEqual(codes({ kind: "model", licenseName: "Apache-2.0" }), ["license_unknown"]);
  // fonts, images and music keep working with any purchased or custom license
  assert.deepEqual(codes({ kind: "font", licenseName: "Commercial license purchased 2026" }), []);
  assert.deepEqual(codes({ kind: "image", licenseName: "CC-BY-NC-4.0" }), ["license_not_allowed"]);
});

test("MPL-2.0 is allowed only when used unmodified", () => {
  assert.equal(classifyLicense("MPL-2.0"), "allowed_unmodified");
  assert.equal(classifyLicense("(MPL-2.0 OR Apache-2.0)"), "allowed");
  assert.equal(classifyLicense("MPL-2.0 AND GPL-3.0"), "disallowed");
  assert.equal(classifyLicense("PolyForm Shield 1.0.0"), "disallowed");
  const base = { assetId: "mb", kind: "software" as const, provenance: "licensed" as const, displayName: "mediabunny", licenseName: "MPL-2.0", recordedAt: "2026-10-16T00:00:00Z" };
  const codes = (r: object) => validateAssetRecord({ ...base, ...r } as never).map((i) => i.code);
  assert.deepEqual(codes({ modifiedByUs: false }), []);
  assert.deepEqual(codes({}), ["license_unmodified_required"]);
  assert.deepEqual(codes({ modifiedByUs: true }), ["license_unmodified_required"]);
});
