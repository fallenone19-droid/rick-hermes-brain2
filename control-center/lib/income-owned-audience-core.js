/**
 * Owned audience + newsletter drafts — pure rules.
 * roadmap_item=michael-income-owned-audience-2caff8
 */

export const OWNED_AUDIENCE_ROADMAP_ITEM =
  "michael-income-owned-audience-2caff8";

export const OWNED_AUDIENCE_CTA_MARKER = "owned-audience-cta-v1";

export const OWNED_AUDIENCE_SAFETY = Object.freeze({
  espSync: "DISABLED",
  sendNewsletter: "DISABLED",
  liveSignupPage: "DISABLED",
  importBuyerEmails: "DISABLED",
});

const FIXTURE_SIGNUP_URL =
  "https://example.invalid/rick-owned-audience-signup-fixture";

export function descriptionIncludesOwnedAudienceCta(text) {
  const t = String(text || "");
  return (
    t.includes(OWNED_AUDIENCE_CTA_MARKER) && t.includes(FIXTURE_SIGNUP_URL)
  );
}
