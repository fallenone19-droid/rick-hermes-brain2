/**
 * Stage 2A authority classes for the local action broker.
 * Stage 2A actions may only use the first three.
 */

export const AUTHORITY_CLASSES = Object.freeze({
  READ_ONLY: "READ_ONLY",
  SAFE_LOCAL_OPERATION: "SAFE_LOCAL_OPERATION",
  BOUNDED_REPAIR: "BOUNDED_REPAIR",
  HUMAN_APPROVAL_REQUIRED: "HUMAN_APPROVAL_REQUIRED",
  PROHIBITED: "PROHIBITED",
});

/** Classes Stage 2A may assign to registered actions. */
export const STAGE2A_ALLOWED_AUTHORITY = Object.freeze([
  AUTHORITY_CLASSES.READ_ONLY,
  AUTHORITY_CLASSES.SAFE_LOCAL_OPERATION,
  AUTHORITY_CLASSES.BOUNDED_REPAIR,
]);

/**
 * Policy: which classes may auto-execute without a bound approval.
 * BOUNDED_REPAIR requires an approved bound approval (or test harness grant).
 */
export function mayAutoExecute(authorityClass) {
  return (
    authorityClass === AUTHORITY_CLASSES.READ_ONLY ||
    authorityClass === AUTHORITY_CLASSES.SAFE_LOCAL_OPERATION
  );
}

export function requiresBoundApproval(authorityClass) {
  return authorityClass === AUTHORITY_CLASSES.BOUNDED_REPAIR;
}
