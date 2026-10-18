# Evidence for the routing change (read-only, non-secret), captured 2026-10-18T22:25:27Z

Provenance: Michael's dashboard readings pasted into the session and saved by Claude Code to RICK_CURSOR_SPEND.json (5:35 PM ET reading); account model list from the doctor's startup check (Cursor GET /models); READY tasks from the live ledger (snapshot in EVIDENCE-2026-10-18-routing-ready-tasks.json, reproduce with `npx tsx scripts/rick-model-routing-table.mts --ledger <it>`). No worker was launched for this.

## Routing switch: history (honest)
- 2026-10-18 ~21:20Z Michael ordered it OFF; Claude Code set enabled:false (backup RICK_MODEL_ROUTING.before-2118z.json).
- 2026-10-18 ~21:41Z PR 803 (first version) landed; as Michael ordered, a watcher set it back to enabled:true.
- Rick is currently stopped by the old on-demand rule until THIS PR lands (log 21:40Z: 'on-demand is in use ($0.07 of $20.00)'); this PR is what lets it run on Grok 4.6 / 4.7 / Composer.
Captured at 2026-10-18T22:25:27Z:
```json
{
  "enabled": true,
  "note": "ON again after PR 803 landed (Michael's order)."
}
```

## RICK_CURSOR_SPEND.json (as saved)
```json
{
 "as_of": "2026-10-18T21:35:00Z",
 "source": "Michael, Cursor dashboard, 5:35 PM ET 2026-10-18 (Cursor Models 1%, Other Models 100% USED, on-demand started: $0.07 of $20). Other Models resets Nov 15.",
 "free_credit": {
  "total_usd": 50,
  "left_usd": 0,
  "expires": "2026-10-20T14:03:00Z"
 },
 "pro_plus_pct": {
  "cursor_models": 1,
  "other_models": 100,
  "grok_bot": 0
 },
 "on_demand": {
  "used_usd": 0.07,
  "limit_usd": 20,
  "fixed": true,
  "accepted_usd": 0.07,
  "accepted_note": "The $0.07 is Other Models overflow Michael has seen; nothing may use Other Models now, so it must not grow. Rick stops if it rises above accepted_usd."
 },
 "pro_plus_allowance_usd": {
  "other_models": 137
 },
 "calibration_note": "Other Models: Rick's estimate since 12:44Z was $57.74 for +42 points on the dashboard, so one point is about $1.37 and the whole bucket about $137 (the old estimate said 6% when the real number was 48%). Cursor Models has no estimate yet (no Grok or Composer launches since the reading): readings only until it has one.",
 "other_models_off_until": "2026-11-15"
}
```

## Account model list (checked 2026-10-18T18:28:08.099Z)
{'grok-4.6': True, 'grok-4.7': True, 'composer-2.5': True} listed models: 46

## Dry run of the spend rules on the real reading
```
reading 2026-10-18T21:35:00Z {"cursor_models":1,"other_models":100,"grok_bot":0} {"used_usd":0.07,"limit_usd":20,"fixed":true,"accepted_usd":0.07,"accepted_note":"The $0.07 is Other Models overflow Michael has seen; nothing may use Other Models now, so it must not grow. Rick stops if it rises above accepted_usd."}
on-demand 0.07 -> none | 0.08 -> ON_DEMAND_IN_USE
cursor_models 100 -> BUCKET_AT_STOP | grok_bot 100 -> BUCKET_AT_STOP
actual reading blocked: none | other-models pct file: 100
account has grok-4.6/grok-4.7/composer-2.5: true,true,true
first try for the 26 READY tasks: {"grok-4.6":21,"composer-2.5":5}
```

## READY tasks and the model each try would use (Other Models level 100)

| task | type | first try | try 2 | try 3 |
|---|---|---|---|---|
| income-kdp-research | research_writing | grok-4.6 | grok-4.7 | composer-2.5 |
| income-pod-research | research_writing | grok-4.6 | grok-4.7 | composer-2.5 |
| income-shorts-research | research_writing | grok-4.6 | grok-4.7 | composer-2.5 |
| income-affiliate-plan | code_build | grok-4.6 | grok-4.7 | composer-2.5 |
| income-saas-slice | small_simple | composer-2.5 | grok-4.6 | grok-4.7 |
| income-game-slice | code_build | grok-4.6 | grok-4.7 | composer-2.5 |
| income-editor-core | small_simple | composer-2.5 | grok-4.6 | grok-4.7 |
| income-gumroad-draft | small_simple | composer-2.5 | grok-4.6 | grok-4.7 |
| income-newsletter-draft | small_simple | composer-2.5 | grok-4.6 | grok-4.7 |
| income-stock-content | code_build | grok-4.6 | grok-4.7 | composer-2.5 |
| income-websites | code_build | grok-4.6 | grok-4.7 | composer-2.5 |
| income-mobile-apps | code_build | grok-4.6 | grok-4.7 | composer-2.5 |
| income-stock-research | research_writing | grok-4.6 | grok-4.7 | composer-2.5 |
| income-assistant | small_simple | composer-2.5 | grok-4.6 | grok-4.7 |
| income-discover-avenues | code_build | grok-4.6 | grok-4.7 | composer-2.5 |
| income-weekly-report | code_build | grok-4.6 | grok-4.7 | composer-2.5 |
| michael-income-coloring-book-pipeline-55465c | code_build | grok-4.6 | grok-4.7 | composer-2.5 |
| michael-income-unit-economics-b07755 | research_writing | grok-4.6 | grok-4.7 | composer-2.5 |
| michael-omni-business-setup-before-first-sale-803cdd | research_writing | grok-4.6 | grok-4.7 | composer-2.5 |
| michael-skills-etsy-digital-playbook-0a4e77 | research_writing | grok-4.6 | grok-4.7 | composer-2.5 |
| michael-skills-kdp-coloring-playbook-e4e7b4 | research_writing | grok-4.6 | grok-4.7 | composer-2.5 |
| michael-skills-video-and-clipping-playbook-00cef0 | research_writing | grok-4.6 | grok-4.7 | composer-2.5 |
| michael-income-apps-games-store-expert-ea8be2 | code_build | grok-4.6 | grok-4.7 | composer-2.5 |
| michael-rick-studio-video-model-rick-studio-open-4d4405 | code_build | grok-4.6 | grok-4.7 | composer-2.5 |
| plan-loop-lesson-fix-l-018 | research_writing | grok-4.6 | grok-4.7 | composer-2.5 |
| plan-michael-rick-research-eval-spend-cap-daea20 | research_writing | grok-4.6 | grok-4.7 | composer-2.5 |
