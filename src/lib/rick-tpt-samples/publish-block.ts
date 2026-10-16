import { MARKETPLACE_SAFETY } from "./contracts";

export function assertNoLiveTptUpload(action: string): void {
  const forbidden =
    /tpt_upload|teachers_pay_teachers_upload|live_list|create_listing|publish_live|activate_listing|ad_spend/i;
  if (forbidden.test(action)) {
    throw new Error(
      `TPT samples pipeline blocked live action: ${action}. ${JSON.stringify(MARKETPLACE_SAFETY)}.`,
    );
  }
}

export async function attemptLiveTptSamplesUpload(_packageId: string): Promise<never> {
  assertNoLiveTptUpload("tpt_upload");
  throw new Error("unreachable");
}
