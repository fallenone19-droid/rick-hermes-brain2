# Control Center Modernization — Stage C

**Authorization:** `APPROVE_CONTROL_CENTER_MODERNIZATION_STAGE_C`  
**Base:** Stage B postmerge main `8da7ab6` / PR #317

## Discovery (Task A)

| Field | Value |
| --- | --- |
| CURRENT_INCOME_ADAPTERS | Catalog: youtube_ads, books_kdp, affiliate, merch_store, creator_brand, websites, sponsorships, digital_products, manual |
| CURRENT_PROVIDER_INTERFACE | Normalized adapter object + `resolveProviderUx` / `syncProvider` |
| CURRENT_PROVIDER_STORAGE | `manual_income_entries` + v5 `provider_connection_meta` / `provider_sync_runs` (no raw secrets) |
| CURRENT_INCOME_NORMALIZATION | settled ≠ pending ≠ estimated |
| CURRENT_SECRET_HANDLING | Env-only OAuth presence checks; never stored/logged/rendered |

Live APIs: no AdSense/Amazon Associates/KDP Retail in-repo. YouTube/Etsy = read-only when env credentials present; otherwise WAITING_FOR_HUMAN_CONFIGURATION. Unsupported sources → MANUAL TRACKING AVAILABLE.

## Delivered

- Read-only income provider framework + Sync Now when configured
- Task lifecycle transitions + audit trail (status ≠ authority)
- Bound approvals (bind required; decision ≠ execution)
- Projects depth views
- Activity filters
- Home operational summary
- Sync & Repair component UX + recovery panel
- Chat context + chat→canonical task creation

## Walls

BOG CLOSED · Decision D NOT_AUTHORIZED · Multi-Agent NO · no spend/publish · NS PARKED_HUMAN untouched · #314/#315 untouched
