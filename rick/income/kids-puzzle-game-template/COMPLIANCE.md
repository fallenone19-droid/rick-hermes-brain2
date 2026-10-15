# Compliance notes (template)

Not legal advice. Use for engineering defaults and store checklist prep.

## COPPA-aligned defaults

- No account creation, email, or age gate that collects personal information.
- No third-party analytics, crash reporters, or ad networks in the default build.
- No network calls from gameplay code (`compliance.js` blocks `fetch` / XHR to non-same-origin URLs).
- Parent-facing screens (settings, monetization, future ads) sit behind the **parent gate** only.

## Google Play Families

- Target **Designed for Families**; keep content kid-appropriate.
- Default build: **no ads**. If ads are ever enabled, use **Families self-certified** ad SDKs only, behind Michael’s approval gate (see `ADS_POLICY.md`).
- Disclose data practices in the Play Data safety form to match the build (default: no collection).

## Apple Kids category

- No outbound links, purchases, or social features in the child-facing UI without parental gating.
- In-app purchases / unlock flows: parent gate + clear parent-only copy.
- Privacy nutrition labels should match “no data collected” for the default template.

## Local progress (optional)

`localStorage` may store puzzle scores and unlock flags **on device only**. No identifiers, no sync. Toggle in `app/js/compliance.js` (`ALLOW_LOCAL_PROGRESS`).
