/**
 * Etsy publish safety — no live listing until human Approve on gate batch.
 */
import { ETSY_SAFETY } from "./contracts";

export function assertNoLiveEtsyPublish(action: string): void {
  const forbidden =
    /etsy_publish|create_listing|update_listing|live_listing|shop_write|upload_listing|activate_listing|ad_spend|etsy_api_write/i;
  if (forbidden.test(action)) {
    throw new Error(
      `Etsy income gate blocked live action: ${action}. ${JSON.stringify(ETSY_SAFETY)}.`,
    );
  }
}

export function assertHumanApprovedBeforePublish(
  gateStatus: string | null | undefined,
): void {
  const s = String(gateStatus || "").toUpperCase();
  if (s !== "APPROVED") {
    throw new Error(
      `Etsy draft publish blocked: gate status must be APPROVED (got ${s || "PENDING"}). ${JSON.stringify(ETSY_SAFETY)}.`,
    );
  }
}

export async function attemptLiveEtsyListingUpload(_draftId: string): Promise<never> {
  assertNoLiveEtsyPublish("etsy_publish");
  throw new Error("unreachable");
}
