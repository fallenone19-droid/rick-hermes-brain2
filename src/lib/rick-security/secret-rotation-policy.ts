/**
 * Rotation schedule guidance — design only. Live rotation requires explicit human ops.
 */

/** Default calendar rotation interval for provider API keys (days). */
export const DEFAULT_PROVIDER_KEY_ROTATION_DAYS = 90;

/** OAuth refresh tokens: review on this cadence (days). */
export const DEFAULT_OAUTH_REFRESH_REVIEW_DAYS = 30;

export type RotationCadence = {
  id: string;
  label: string;
  intervalDays: number;
  immediateOnSuspectedExposure: true;
};

export const SECRET_ROTATION_CADENCES: RotationCadence[] = [
  {
    id: "provider_api_key",
    label: "Provider API keys (OpenAI, Brave, Etsy, etc.)",
    intervalDays: DEFAULT_PROVIDER_KEY_ROTATION_DAYS,
    immediateOnSuspectedExposure: true,
  },
  {
    id: "oauth_refresh",
    label: "OAuth refresh tokens and app secrets",
    intervalDays: DEFAULT_OAUTH_REFRESH_REVIEW_DAYS,
    immediateOnSuspectedExposure: true,
  },
  {
    id: "discord_webhook",
    label: "Discord webhooks and bot tokens",
    intervalDays: DEFAULT_PROVIDER_KEY_ROTATION_DAYS,
    immediateOnSuspectedExposure: true,
  },
];

export type ExposureResponse = {
  rotateImmediately: true;
  revokeOldCredential: true;
  auditLogsForLeak: true;
  humanOpsRequired: true;
  detail: string;
};

/** Suspected exposure always blocks automation until Michael completes ops outside chat. */
export function exposureRotationResponse(reason: string): ExposureResponse {
  const detail = String(reason || "suspected_exposure").trim() || "suspected_exposure";
  return {
    rotateImmediately: true,
    revokeOldCredential: true,
    auditLogsForLeak: true,
    humanOpsRequired: true,
    detail,
  };
}
