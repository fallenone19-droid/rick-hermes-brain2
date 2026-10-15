# Ads policy (ships OFF)

`monetization.js` sets `ADS_ENABLED = false`. Smoke tests fail if this flips true without an explicit Michael gate artifact.

If ads are ever proposed:

1. **Michael gate** — separate approval; not enabled by reskin alone.
2. **Families-certified** ad SDKs only (Google Families Self-Certified Ads SDK list).
3. No personalized ads, no behavioral tracking, no third-party data brokers.
4. Ads only in parent-approved builds; never on the child play surface by default.

Until then: **no ad SDK scripts, no ad network domains, no ad placeholders.**
