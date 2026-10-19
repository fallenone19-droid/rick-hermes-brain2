---
title: Platform policy (rules per platform, dated)
type: knowledge
status: ACTIVE (catalog maintained by rick-platform-policy-watch)
owner: agent_auditor (Quality and Compliance manager)
updated: 2026-10-16
written_by: rick-platform-policy-watch worker
---

# Platform policy

One section per platform (YouTube, Amazon KDP, Etsy, TikTok, Facebook/Instagram Reels, Merch and print-on-demand sites, Apple and Google app stores, clipping marketplaces). Each rule: what it says, source, date checked, status (CURRENT, STALE older than 90 days, CHANGED). Filled and re-checked on a schedule by the `rick-platform-policy-watch` roadmap item; every product gets a pre-submit check against this note. Follow `research-method.md` for sources and dates. NEVER use multiple accounts to evade limits.

## Operator commands

```bash
# Scheduled watch (fixture mode default; writes state under %LOCALAPPDATA%\\hermes\\data)
npx tsx scripts/rick-platform-policy-watch.mts
npx tsx scripts/rick-platform-policy-watch.mts --write-skill-note

# Pre-submit screen for one listing/product
npx tsx scripts/rick-platform-policy-check.mts --platform etsy --title "My PDF pack"
```

The default pass is a **staleness reminder only**: it compares the catalog's own check dates with today and fetches nothing. `--mode live` really fetches each rule page that has a link as its source, compares the visible text with the last run (stored in the watch state) and marks the rules on a changed page `CHANGED`; pages that cannot be read (blocked, empty) are reported as unreadable and keep their last good copy. Neither pass updates the "last re-read by a person" dates: only a person re-reading the rule does. Pre-submit signals are derived from facts (`facts` on the check: titles submitted in 24 h for the KDP cap, clip watermark/repost/music licence for TikTok and Reels, collected versus declared data for the app stores). Money decisions still need a human re-read when rules are `[SINGLE SOURCE]`, STALE or CHANGED.

## Known today (Michael roadmap + bundled catalog)

- YouTube (July 2026): repetitive or template content can be demonetized, and so can AI personas giving finance, health or legal advice. (source: Roadmap 1 Additions 2026-10-13 — also in bundled catalog; re-check official YouTube reused-content policies)
- Amazon KDP: AI-generated content must be disclosed; new titles are often cited at 3 per day cap for new accounts. (source: Roadmap 1 Additions 2026-10-13 — verify on KDP help)
- Cross-platform: spread income across platforms; **never** use multiple accounts to evade limits. (source: Goals / Michael policy)

## Rule catalog (machine-checked)

| Platform | Rule | Source | Last re-read by a person | Status | Page check | Confidence |
|---|---|---|---|---|---|---|
| youtube | Never use multiple accounts to evade platform limits, strikes, or monetization caps. | 01 Human/Goals.md (Michael policy, paraphrase) | 2026-10-16 | CURRENT | no link: manual re-read only | high |
| youtube | Repetitive, mass-produced, or template-only videos can be demonetized under reused / low-effort content policies. | https://support.google.com/youtube/answer/1311392 | 2026-10-13 | CURRENT | page text changes on every load: manual re-read only | single_source |
| youtube | AI personas or faceless channels giving finance, health, or legal advice face elevated demonetization and policy risk. | Roadmap 1 Additions 2026-10-13 (re-check YouTube advertiser-friendly / monetization policies) | 2026-10-13 | CURRENT | no link: manual re-read only | single_source |
| amazon_kdp | AI-generated or AI-assisted book content must be disclosed in KDP; undisclosed AI-assisted content is a policy violation. | https://kdp.amazon.com/en_US/help/topic/G202131170 | 2026-10-13 | CURRENT | unchanged | single_source |
| amazon_kdp | New KDP title creation may be rate-limited (commonly cited 3 titles per day for new accounts); plan publishing cadence accordingly. | Roadmap 1 Additions 2026-10-13 (verify in KDP help) | 2026-10-13 | CURRENT | no link: manual re-read only | single_source |
| etsy | Etsy requires disclosure when listings include AI-generated imagery or text; use the seller disclosure controls and honest copy. | https://www.etsy.com/legal/policy/sellers/etsy-creativity-standards/10017512284 | 2026-10-15 | CURRENT | page not readable by the check: manual re-read only | single_source |
| etsy | Digital listings must meet Creativity Standards (designed by seller); resold or purely scraped templates risk removal. | https://www.etsy.com/legal/policy/sellers/etsy-creativity-standards/10017512284 | 2026-10-15 | CURRENT | page not readable by the check: manual re-read only | single_source |
| tiktok | TikTok rewards original content; repetitive reposts, watermark-stacked clips, and spammy CTAs risk reduced distribution or strikes. | https://www.tiktok.com/community-guidelines/en/integrity-authenticity | 2026-10-16 | CURRENT | page not readable by the check: manual re-read only | single_source |
| meta_reels | Reels/Shorts on Meta need licensed or platform-library music; unlicensed commercial tracks risk muting or takedowns. | https://www.facebook.com/legal/terms | 2026-10-16 | CURRENT | unchanged | single_source |
| merch_pod | Print-on-demand designs must not use third-party IP, celebrity likeness, or trademarked phrases without a license. | platform-policy.md + trademark screen (bundled lists) | 2026-10-16 | CURRENT | no link: manual re-read only | medium |
| apple_app_store | App Store apps need accurate privacy nutrition labels and permission strings; misleading data collection claims risk rejection. | https://developer.apple.com/app-store/review/guidelines/ | 2026-10-16 | CURRENT | unchanged | single_source |
| google_play | Google Play requires a completed Data safety form matching actual SDK behavior. | https://support.google.com/googleplay/android-developer/answer/10787469 | 2026-10-16 | CURRENT | page text changes on every load: manual re-read only | single_source |
| clipping | Paid clipping / UGC campaigns must disclose sponsorship per FTC; do not fake organic posts. | https://www.ftc.gov/business-guidance/resources/disclosures-101-social-media-influencers | 2026-10-14 | CURRENT | unchanged | medium |
## Avenue playbooks (where detail lives)

| Avenue | Playbook | Experiment log |
|---|---|---|
| Etsy digital | `etsy-digital.md` | `etsy-experiments.md` |
| Video | `video-editing.md` | `video-experiments.md` |
| KDP / books | `amazon-kdp.md` | `kdp-experiments.md` |
| Other digital SKUs | `digital-products.md` | `digital-experiments.md` |
| Local services | `local-business.md` | (offers logged in playbook §9) |
| Websites | `websites.md` | (offers logged in playbook §9) |
| Merch / affiliate | `affiliate.md` | `merch-experiments.md`, `affiliate-experiments.md` |
| Newsletters | `newsletters.md` | (sends logged in playbook §9) |
| Personal assistant | `personal-assistant.md` | (drafts only) |
| Stock content | `stock-content.md` | (uploads logged in playbook §9) |
| Stock research | `stock-research.md` | paper log in playbook §9 |
| SaaS | `saas.md` | (playbook §9) |
| Mobile games | `mobile-games.md` | (playbook §9) |
| Mobile apps | `mobile-apps.md` | (playbook §9) |

Workers merge platform-specific findings into the playbook **and** a dated row here when a rule is cross-platform.

## Update log

| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-19 | Cursor worker (`skills-remaining-areas`, `rt_86e806e78208`) | Avenue index rows for affiliate, newsletters, PA, stock, SaaS, mobile | Remaining stub playbooks |
| 2026-10-16 | rick-platform-policy-watch | Refreshed rule catalog table; stale=0; changed pages=0 | rick-platform-policy-watch scheduled pass |
| 2026-10-16 | rick-platform-policy-watch | Refreshed rule catalog table; stale=0; changed pages=0 | rick-platform-policy-watch scheduled pass |
| 2026-10-16 | claude (audit 628 fix) | Watch is a staleness reminder unless run live; live mode fetches rule pages and keeps CHANGED rules pending until a person re-reads them; facts become pre-submit signals; table gains a Page check column | audit 2026-10-16 found the watch checked nothing |
| 2026-10-16 | rick-platform-policy-watch | Bundled rule catalog, watch + pre-submit scripts, skill note table | roadmap michael-rick-platform-policy-watch-054eb7 |
| 2026-10-15 | Cursor worker (income-skills-pass) | Avenue index table; update log. | Link starter policy note to new playbooks |
