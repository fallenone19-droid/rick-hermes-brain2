/**
 * Marketplace safety — draft packages only; no live Etsy / TPT listing.
 */
import { MARKETPLACE_SAFETY } from "./contracts";

export function assertNoLiveKidsPrintablesListing(action: string): void {
  const forbidden =
    /etsy_publish|etsy_create_listing|tpt_upload|teachers_pay_teachers_upload|live_list|create_listing|publish_live|activate_listing|ad_spend/i;
  if (forbidden.test(action)) {
    throw new Error(
      `Kids printables pipeline blocked live action: ${action}. ${JSON.stringify(MARKETPLACE_SAFETY)}.`,
    );
  }
}

export async function attemptLiveEtsyKidsPrintablesList(
  _packageId: string,
): Promise<never> {
  assertNoLiveKidsPrintablesListing("etsy_create_listing");
  throw new Error("unreachable");
}

export async function attemptLiveTptKidsPrintablesUpload(
  _packageId: string,
): Promise<never> {
  assertNoLiveKidsPrintablesListing("tpt_upload");
  throw new Error("unreachable");
}
