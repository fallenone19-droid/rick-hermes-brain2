import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  OWNED_AUDIENCE_ROADMAP_ITEM,
  OWNED_AUDIENCE_SAFETY,
  OWNED_AUDIENCE_CTA_MARKER,
  descriptionIncludesOwnedAudienceCta,
} from "../lib/income-owned-audience-core.js";

describe("income-owned-audience-core", () => {
  it("roadmap item and safety flags", () => {
    assert.equal(
      OWNED_AUDIENCE_ROADMAP_ITEM,
      "michael-income-owned-audience-2caff8",
    );
    assert.equal(OWNED_AUDIENCE_SAFETY.sendNewsletter, "DISABLED");
    assert.equal(OWNED_AUDIENCE_CTA_MARKER, "owned-audience-cta-v1");
  });

  it("detects list CTA marker in copy", () => {
    const sample = `Join the test email list\nSign up: https://example.invalid/rick-owned-audience-signup-fixture\nMarker: ${OWNED_AUDIENCE_CTA_MARKER}`;
    assert.equal(descriptionIncludesOwnedAudienceCta(sample), true);
    assert.equal(descriptionIncludesOwnedAudienceCta("no list here"), false);
  });
});
