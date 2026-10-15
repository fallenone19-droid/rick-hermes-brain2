# Monetization (default)

**Ships configured for paid / one-time unlock — not live billing in this web template.**

| Mode | Store behavior | Template behavior |
| --- | --- | --- |
| `paid` | List at $1–2; full game included | All games unlocked in demo |
| `one_time_unlock` | Free download; full pack via IAP | Extra games locked until parent gate + mock “unlock” |

Configure in `reskin/default.json` → `monetization.mode` and `monetization.priceHintUsd`.

Real IAP requires platform billing (Play Billing / StoreKit) in a native wrapper — not implemented here.

**No ads** in default builds. See `ADS_POLICY.md`.
