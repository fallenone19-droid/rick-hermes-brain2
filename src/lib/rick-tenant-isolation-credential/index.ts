/**
 * TI-E Credential architecture — public stamp + vault + walls.
 * APPROVE_TI_E_IMPLEMENTATION only. Does not authorize F / BOG / Multi-Agent.
 */
export {
  eLetterLockStamp,
  E_AUTHORITY_WALL,
  E_AUTHORIZATION,
  C5_AUTHORITY_WALL,
  C4_AUTHORITY_WALL,
  C3_AUTHORITY_WALL,
} from "./letter-lock";

export {
  clearCredentialVaultForTests,
  createCredential,
  rotateCredential,
  revokeCredential,
  retrieveCredential,
  describeCredential,
  uiCredentialView,
  sanitizeCredentialError,
  receiptContainsSecretMaterial,
  credentialPossessionIsNotAuthority,
  providerAccessIsNotAuthority,
  processEnvIsNotTenantAuthority,
  roleIsNotCredentialAuthority,
  claimAuthorityFromProcessEnv,
  claimCredentialAuthorityFromRole,
  rejectBodyForgedVaultTenantId,
  workerSandboxInheritSecret,
  injectOauthSecretCrossTenant,
  ccPasswordHashView,
  sessionSecretRotateLeakCheck,
  classifyHermesDotenv,
  hermesDotenvIsNotMultiTenantVault,
  eCanBypassC3,
  eCanBypassC4,
  eCanBypassC5,
  listHandlesForTenant,
  type CredentialHandle,
  type CredentialKind,
  type CredentialReceipt,
  type CredentialStatus,
  type EDenyCode,
  type EResult,
} from "./vault";
