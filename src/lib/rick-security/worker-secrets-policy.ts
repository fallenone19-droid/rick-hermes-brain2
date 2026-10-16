/**
 * Canonical worker preamble — secrets handling (Goals.md / rick-sec-secrets).
 */
export const WORKER_SECRETS_POLICY =
  "rick-sec-secrets. Keys only in .env or the secret store. Never in code, logs, prompts, the vault, training data, or chat. Secret-scan every PR and block the gate if one is found. Rotate keys on a schedule and immediately if exposure is suspected. Source: 01 Human/Goals.md.";
