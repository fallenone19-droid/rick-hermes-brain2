# Bad examples: security-fix

## 647, 722, 723: rick-sec-approvals (C, C, C)
- 722: "only Michael's verified identity" passed in every real flow because every caller passed the fixed string 'michael'; two copies of the identity check disagreed; the merge path was not bound to the full PR/head/base/diff; disabling the entry-hash check failed no test (the "parity" test only checked a hash was 64 characters long). Lines S2, S4, S5, S6.
- 723: on a corrupt log the gate was written APPROVED first and "Refused" came after; the append checked only the last line; no test drove the real routes. Lines S3, S4, S5.

## 645: secrets scanner built, never wired into a gate (D)
- A scanner nothing calls protects nothing. Line S7.

## 599: prompt-injection policy applied to one path only (C)
- A rule enforced in one path is enforced nowhere. Line S2.

Pattern: the check exists but the real path does not run it, and the tests do not notice.
