/**
 * Publishing safety — same posture as Books Stage 6 (prep only).
 */
import { KDP_SAFETY } from "./contracts";

export function assertNoLiveKdpActivityPublish(action: string): void {
  const forbidden =
    /kdp_upload|kdp_publish|live_upload|retailer_upload|publish_live|create_listing|accept_terms|ad_spend|list_on_amazon/i;
  if (forbidden.test(action)) {
    throw new Error(
      `Activity book pipeline blocked live action: ${action}. ${JSON.stringify(KDP_SAFETY)}.`,
    );
  }
}

export async function attemptLiveKdpActivityUpload(_packageId: string): Promise<never> {
  assertNoLiveKdpActivityPublish("kdp_upload");
  throw new Error("unreachable");
}
