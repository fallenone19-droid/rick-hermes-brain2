/**
 * Durable Night Shift completed-work fingerprints.
 * Discovery MUST consult this registry before creating new ordinary tasks.
 * Do not delete entries — mark COMPLETED only.
 */
import type {
  CompletedFingerprintRegistry,
  DiscoveryCandidateInput,
  DiscoveryDisposition,
} from "./types";

export const COMPLETED_FINGERPRINT_REGISTRY: CompletedFingerprintRegistry =
{
  "schema": "rick.night-shift.completed-fingerprints.v1",
  "updatedAt": "2026-09-18T23:26:00Z",
  "sourceSession": "night-shift__2026-09-18T02-04-03Z",
  "completedPrRange": [
    129,
    158
  ],
  "fingerprints": [
    {
      "fingerprintId": "fp-pr-129",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 129,
      "mergeCommit": "18e5601f5657245210924d3b458b6b8d97aea6e3",
      "title": "fix(types): ordinary tsc hygiene (pr-handoff, pen-tests, supervisor fixtures) (#129)",
      "taskIds": [
        "NS-PR-129"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-PR-129"
      ],
      "remediationClass": "tsc_hygiene",
      "rootCauseSignature": "tsc:pr-handoff-emptyDevelopmentOutput+pen-tests-discriminant+supervisor-fixture-dedupe",
      "problemSignature": "ordinary_tsc_hygiene:pr_handoff_pen_tests_supervisor_fixtures",
      "affectedFiles": [
        "src/lib/rick-cyber/pen-tests.ts",
        "src/lib/rick-dev-orchestrator/pr-handoff.ts",
        "src/lib/rick-development-supervisor/fixtures.ts"
      ],
      "diagnostics": [
        "TS2740 DevelopmentOutputManifest",
        "TS2339 pen-tests reason",
        "fixture narrowing"
      ]
    },
    {
      "fingerprintId": "fp-pr-130",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 130,
      "mergeCommit": "59b80826abba960b5992f8ee6487876343b294d7",
      "title": "fix(types): ordinary tsc hygiene (books/exec/bridge smokes) (#130)",
      "taskIds": [
        "NS-PR-130"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-PR-130"
      ],
      "remediationClass": "tsc_hygiene",
      "rootCauseSignature": "tsc:books_exec_bridge_smoke_arg_counts_and_types",
      "problemSignature": "ordinary_tsc_hygiene:books_exec_bridge_smokes",
      "affectedFiles": [
        "scripts/rick-books-stage1-smoke.ts",
        "scripts/rick-books-stage2-smoke.ts",
        "scripts/rick-books-stage4-smoke.ts",
        "scripts/rick-books-stage5-smoke.ts",
        "scripts/rick-books-stage6-smoke.ts",
        "scripts/rick-dev-openai-cursor-bridge-stage1-smoke.ts",
        "scripts/rick-execution-stage1-smoke.ts",
        "src/lib/rick-dev-review/index.ts"
      ],
      "diagnostics": [
        "TS2554 Expected 3 arguments",
        "TS2345 RickOutcome",
        "TS2339 PublishingPackage"
      ]
    },
    {
      "fingerprintId": "fp-pr-131",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 131,
      "mergeCommit": "fffda5c5993807d5ea75e80ddf4ca316e07a83de",
      "title": "fix(types): ordinary tsc hygiene (smokes + money-negative) (#131)",
      "taskIds": [
        "NS-PR-131"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-PR-131"
      ],
      "remediationClass": "tsc_hygiene",
      "rootCauseSignature": "tsc:ordinary_smokes_and_money_negative_comparisons",
      "problemSignature": "ordinary_tsc_hygiene:smokes_money_negative",
      "affectedFiles": [
        "scripts/rick-brave-live-acceptance.ts",
        "scripts/rick-cybersecurity-stage3-smoke.ts",
        "scripts/rick-dev-automation-bridge-stage1-smoke.ts",
        "scripts/rick-dev-automation-money-negative.ts",
        "scripts/rick-multi-agent-stage1-smoke.ts",
        "scripts/rick-software-factory-stage1-smoke.ts",
        "scripts/rick-software-verification-stage2-smoke.ts",
        "scripts/rick-trend-stage1-smoke.ts",
        "scripts/rick-virtual-creator-character-engine-audit.ts",
        "scripts/rick-virtual-creator-content-factory-final-audit.ts"
      ],
      "diagnostics": [
        "TS2367 BLOCKED comparison",
        "TS2345 ProcessEnv",
        "RoadmapStage status"
      ]
    },
    {
      "fingerprintId": "fp-pr-132",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 132,
      "mergeCommit": "7a8f1df1e806d380fed758348390ba7502b4c444",
      "title": "fix(test): align orchestrator smoke + ordinary lint hygiene (#132)",
      "taskIds": [
        "NS-PR-132"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-PR-132"
      ],
      "remediationClass": "smoke_assert_and_lint_hygiene",
      "rootCauseSignature": "orch_smoke_assert_align+control_deck_audit_lint",
      "problemSignature": "ordinary_hygiene:orchestrator_smoke_lint",
      "affectedFiles": [
        "scripts/rick-control-deck-live-acceptance-stage21-audit.ts",
        "scripts/rick-control-deck-live-acceptance-stage21-smoke.ts",
        "scripts/rick-dev-orchestrator-stage1-smoke.ts",
        "scripts/rick-virtual-creator-character-engine-audit.ts"
      ],
      "diagnostics": [
        "orchestrator smoke assert drift",
        "unused/lint in VC/control-deck audits"
      ]
    },
    {
      "fingerprintId": "fp-pr-133",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 133,
      "mergeCommit": "7d9fffb10b869465d778d2b3aedfb0055b3d81ac",
      "title": "fix(lint): ordinary control-deck/orch smoke hygiene (#133)",
      "taskIds": [
        "NS-PR-133"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-PR-133"
      ],
      "remediationClass": "lint_hygiene",
      "rootCauseSignature": "eslint:control_deck_orch_smoke_unused",
      "problemSignature": "ordinary_lint_hygiene:control_deck_orch_smokes",
      "affectedFiles": [
        "scripts/rick-control-deck-live-acceptance-stage21-smoke.ts",
        "scripts/rick-control-deck-live-read-stage2-smoke.ts",
        "scripts/rick-dev-orchestrator-stage1-smoke.ts"
      ],
      "diagnostics": [
        "@typescript-eslint/no-unused-vars"
      ]
    },
    {
      "fingerprintId": "fp-pr-134",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 134,
      "mergeCommit": "ff83e02e1033ea7783270bbe9365b46a7d409255",
      "title": "chore(hygiene): drop dead VC audit script + ordinary unused cleanup (#134)",
      "taskIds": [
        "NS-PR-134"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-PR-134"
      ],
      "remediationClass": "dead_script_and_unused_cleanup",
      "rootCauseSignature": "package_script_dead_vc_audit+ordinary_unused",
      "problemSignature": "ordinary_hygiene:dead_vc_audit_script_unused",
      "affectedFiles": [
        "control-center/lib/db.js",
        "package.json",
        "scripts/rick-nested-smoke-isolation-smoke.ts",
        "scripts/rick-virtual-creator-content-factory-final-audit.ts",
        "src/lib/rick-dev-orchestrator/automation-loop.ts",
        "src/lib/rick-research/pipeline.ts",
        "src/lib/rick-software-factory/planning.ts"
      ],
      "diagnostics": [
        "dead package script VC audit",
        "unused vars"
      ]
    },
    {
      "fingerprintId": "fp-pr-135",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 135,
      "mergeCommit": "dc295f18ebc388b28e88936d261a761161b3f72f",
      "title": "fix(types): Control Deck live-read stage2 smoke metrics.json narrowing (#135)",
      "taskIds": [
        "NS-P9-001"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P9-001"
      ],
      "remediationClass": "tsc_narrowing",
      "rootCauseSignature": "tsc:TS18046:metrics.json unknown in live-read-stage2-smoke",
      "problemSignature": "ordinary_tsc:control_deck_live_read_metrics_json_unknown",
      "affectedFiles": [
        "scripts/rick-control-deck-live-read-stage2-smoke.ts"
      ],
      "diagnostics": [
        "TS18046 metrics.json unknown"
      ]
    },
    {
      "fingerprintId": "fp-pr-136",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 136,
      "mergeCommit": "4a4f88e43d6480f67ea2e7768026c2837f8e9540",
      "title": "chore(lint): ordinary unused-vars hygiene (smokes + libs) (#136)",
      "taskIds": [
        "NS-P9-005"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P9-005"
      ],
      "remediationClass": "eslint_unused_vars",
      "rootCauseSignature": "eslint:no-unused-vars batch smokes_libs",
      "problemSignature": "ordinary_lint:unused_vars_batch_smokes_libs",
      "affectedFiles": [
        "scripts/rick-autonomy-enforcement-smoke.ts",
        "scripts/rick-books-stage4-smoke.ts",
        "scripts/rick-brave-stage1-smoke.ts",
        "scripts/rick-control-deck-analytics-stage1-smoke.ts",
        "scripts/rick-cybersecurity-stage2-smoke.ts",
        "scripts/rick-cybersecurity-stage5-smoke.ts",
        "scripts/rick-dev-automation-bridge-stage1-smoke.ts",
        "scripts/rick-dev-automation-stage2-1-unattended-smoke.ts",
        "scripts/rick-dev-automation-stage2-smoke.ts",
        "scripts/rick-dev-orchestrator-cli.ts",
        "scripts/rick-eyes-opportunity-integration-smoke.ts",
        "scripts/rick-eyes-stage5-capability-audit.ts",
        "scripts/rick-eyes-stage7-capability-audit.ts",
        "scripts/rick-eyes-stage7-smoke.ts",
        "scripts/rick-multi-agent-stage1-smoke.ts",
        "scripts/rick-nested-smoke-isolation-audit.ts",
        "scripts/rick-opportunity-scout-stage1-smoke.ts",
        "scripts/rick-trend-stage1-smoke.ts",
        "src/lib/rick-autonomy/enforcement.ts",
        "src/lib/rick-books/pipeline.ts",
        "src/lib/rick-books/publishing-prep.ts",
        "src/lib/rick-books/stage2-contracts.ts",
        "src/lib/rick-control-deck-analytics/adapter.ts",
        "src/lib/rick-core/tools.ts",
        "src/lib/rick-cyber/alerting.ts",
        "src/lib/rick-cyber/api-guard.ts",
        "src/lib/rick-cyber/node-identity.ts",
        "src/lib/rick-cyber/security95-readiness.ts",
        "src/lib/rick-dev-orchestrator/discord-notifier.ts",
        "src/lib/rick-dev-review/review-provider.ts",
        "src/lib/rick-dev-review/review-request.ts",
        "src/lib/rick-development-supervisor/fixtures.ts",
        "src/lib/rick-execution/engine.ts",
        "src/lib/rick-feedback/engine.ts",
        "src/lib/rick-mechanical-post-merge-bookkeeping/patch-compute.ts",
        "src/lib/rick-opportunity/workflow.ts",
        "src/lib/rick-research/adapters/page-fetch.ts",
        "src/lib/rick-research/assess-credibility.ts",
        "src/lib/rick-research/assess-evidence-quality.ts",
        "src/lib/rick-research/conflict/compare.ts",
        "src/lib/rick-research/conflict/resolve.ts",
        "src/lib/rick-research/cost/accounting.ts",
        "src/lib/rick-research/registry.ts",
        "src/lib/rick-research/research-history.ts",
        "src/lib/rick-research/research-vault-sync.ts",
        "src/lib/rick-scout/engine.ts",
        "src/lib/rick-software-factory/planning.ts"
      ],
      "diagnostics": [
        "@typescript-eslint/no-unused-vars"
      ]
    },
    {
      "fingerprintId": "fp-pr-137",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 137,
      "mergeCommit": "345c9791cef25ae0d5e2ee20994c83638aa3ec05",
      "title": "chore(lint): ordinary unused-vars (CC/CD tests, monitoring, recovery) (#137)",
      "taskIds": [
        "NS-P9-006"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P9-006"
      ],
      "remediationClass": "eslint_unused_vars",
      "rootCauseSignature": "eslint:no-unused-vars batch cc_cd_monitoring_recovery",
      "problemSignature": "ordinary_lint:unused_vars_batch_cc_cd_monitoring_recovery",
      "affectedFiles": [
        "control-center/lib/perimeter-status.js",
        "control-center/public/live-refresh.js",
        "control-center/server.js",
        "control-deck/test/connectors-stage2.test.js",
        "control-deck/test/first-run.test.js",
        "control-deck/test/migration.test.js",
        "src/lib/rick-monitoring-alerting-foundation/alerts.ts",
        "src/lib/rick-monitoring-alerting-foundation/evidence.ts",
        "src/lib/rick-monitoring-alerting-foundation/notify-boundary.ts",
        "src/lib/rick-monitoring-alerting-foundation/severity.ts",
        "src/lib/rick-recovery-validation/execute-fixture.ts",
        "src/lib/rick-recovery-validation/fixtures.ts",
        "src/lib/rick-recovery-validation/plan.ts",
        "src/lib/rick-recovery-validation/receipts.ts",
        "src/lib/rick-recovery-validation/targets.ts"
      ],
      "diagnostics": [
        "@typescript-eslint/no-unused-vars"
      ]
    },
    {
      "fingerprintId": "fp-pr-138",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 138,
      "mergeCommit": "a8a260bab66bda8f3288b08726244c336355cae5",
      "title": "fix(test): align unattended + notifications books-stage assertions (#138)",
      "taskIds": [
        "NS-P17-001",
        "NS-P17-002"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P17-001",
        "NS-P17-002"
      ],
      "remediationClass": "smoke_assert_align",
      "rootCauseSignature": "assert:books-stage6/7 status drift vs durable/fixture",
      "problemSignature": "ordinary_assert:unattended_notifications_books_stage_status",
      "affectedFiles": [
        "scripts/rick-dev-automation-stage2-1-unattended-smoke.ts",
        "scripts/rick-dev-notifications-production-readiness-smoke.ts"
      ],
      "diagnostics": [
        "books-stage7 expected PASS vs fixture PLANNED",
        "books-stage6 expected APPROVED vs durable PASS"
      ]
    },
    {
      "fingerprintId": "fp-pr-140",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 140,
      "mergeCommit": "e9ca21f882264982bfebefc178294ef7dd0bc556",
      "title": "chore(lint): prefer-const + RoadmapStage typing in ordinary scripts (#140)",
      "taskIds": [
        "NS-P18-001"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P18-001"
      ],
      "remediationClass": "tsc_typing",
      "rootCauseSignature": "eslint:no-explicit-any baseStage return in stage2-3-1-smoke",
      "problemSignature": "ordinary_typing:stage2_3_1_baseStage_any_to_RoadmapStage",
      "affectedFiles": [
        "scripts/rick-dev-automation-stage2-3-1-smoke.ts"
      ],
      "diagnostics": [
        "@typescript-eslint/no-explicit-any",
        "baseStage(): any"
      ],
      "openaiReviewId": "sup_e292dacdb11d1581",
      "reviewedDiffHash": "8767f289137495afbba9d3fbe42059548259383530f0573c642e44403b77482b"
    },
    {
      "fingerprintId": "fp-pr-141",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 141,
      "mergeCommit": "cf7a884e8b1511b75eb7d226f68d8b46d6a01a37",
      "title": "chore(night-shift): retire #129\u2013#138 from active plan; add discovery guard (#141)",
      "taskIds": [
        "NS-PLAN-CLEANUP-129-138"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-PLAN-CLEANUP-129-138"
      ],
      "remediationClass": "duplicate_discovery_guard",
      "rootCauseSignature": "night-shift:missing_completed_fingerprints_for_merged_ordinary_prs",
      "problemSignature": "ordinary_bookkeeping:night_shift_completed_fingerprint_registry_and_discovery_guard",
      "affectedFiles": [
        "package.json",
        "rick/reviews/night-shift/NIGHT_SHIFT_ACTIVE_BACKLOG.md",
        "scripts/rick-night-shift-discovery-guard-smoke.ts",
        "src/lib/rick-night-shift/completed-fingerprints.ts",
        "src/lib/rick-night-shift/index.ts",
        "src/lib/rick-night-shift/types.ts"
      ],
      "diagnostics": [
        "active plan still listed completed #129-#138",
        "rediscovery recreating equivalent ordinary tasks"
      ],
      "openaiReviewId": "sup_307d7e078ff1a2fe",
      "reviewedDiffHash": "62db662cc6cdf996f4dfb0ad4e2239c08a69cfb2af99728d059affcd2126d894",
      "notes": "Do not rebuild the same duplicate-discovery guard as new work."
    },
    {
      "fingerprintId": "fp-pr-143",
      "kind": "TEST_ONLY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 143,
      "mergeCommit": "9c6fd4197dfc17952c56029b2a4887cb717a171e",
      "title": "fix(test): align phase12–15 skip-to-phase smoke with STRAY lock (#143)",
      "taskIds": [
        "NS-P9-003",
        "PHASE12_FIX",
        "PHASE15_ASSERTION_FIX"
      ],
      "stageId": "phase12-phase15-postmerge-closeout",
      "nightShiftBacklogIds": [
        "NS-P9-003"
      ],
      "remediationClass": "smoke_assert_align",
      "rootCauseSignature": "FACTORY_STRAY_RE skip-to-phase still STRAY; smoke asserted non-STRAY",
      "problemSignature": "stray_smoke:phase12_15_skip_to_phase_outdated_assertions",
      "affectedFiles": [
        "scripts/phase12-hybrid-smoke.ts",
        "scripts/phase13-autonomy-smoke.ts",
        "scripts/phase14-learn-smoke.ts",
        "scripts/phase14-capability-audit.ts",
        "scripts/phase15-command-smoke.ts",
        "rick/reviews/phase12/RICK_HANDOFF__phase12-phase15-test-only-replacement__phase12-15-test-only-replacement__2026-09-18T12-20-36Z.md"
      ],
      "diagnostics": [
        "smoke:phase12 FAIL skip-to-phase",
        "smoke:phase15 FAIL skip-to-phase",
        "stale !isFactoryStray(skip to phase N) assertions"
      ],
      "openaiReviewId": "sup_03fe60ee60706fc6",
      "reviewedDiffHash": "717873a53026f7db496f390dc1d842915f2c771fced4fb48d98f288d42cd2fc0",
      "notes": "TEST_ONLY replacement for MIXED PR #114. Future rediscovery → ALREADY_COMPLETED unless REAL_REGRESSION with fresh failing smoke evidence."
    },
    {
      "fingerprintId": "fp-pr-146",
      "kind": "ORDINARY_BOUNDED_RELIABILITY_FIX",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 146,
      "mergeCommit": "626c0ab741aae0fe2175176639fa323c93904c02",
      "title": "fix(control-deck): migrate before OAuth env hydrate on first-run (NS-P13-001) (#146)",
      "taskIds": [
        "NS-P13-001"
      ],
      "stageId": "control-deck-first-run-fix",
      "nightShiftBacklogIds": [
        "NS-P13-001"
      ],
      "remediationClass": "startup_order_only",
      "rootCauseSignature": "applyOAuthEnvFromStore invoked before runMigrations",
      "problemSignature": "control_deck:first_run_fresh_db_no_such_table_settings",
      "affectedFiles": [
        "control-deck/server.js",
        "control-deck/test/first-run.test.js"
      ],
      "diagnostics": [
        "no such table: settings",
        "applyOAuthEnvFromStore before runMigrations",
        "control-deck first-run FAIL"
      ],
      "openaiReviewId": "sup_a4b36d71fe65ebf8",
      "reviewedDiffHash": "b32eeaf4a084b4f150f6497ac2435c5fef133b5242e5969162aea92ba657ab45",
      "notes": "STARTUP_ORDER_ONLY: removed module-top applyOAuthEnvFromStore; retained post-migration hydrate in boot(). Future rediscovery → ALREADY_COMPLETED unless REAL_REGRESSION."
    },
    {
      "fingerprintId": "fp-pr-149",
      "kind": "SENSITIVE_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 149,
      "mergeCommit": "293cb9918ca38abcca5d26de76f15e9edeb19cca",
      "title": "TI-D3: Hermes partition design-only (Stage 605) (#149)",
      "taskIds": [
        "TI-D3"
      ],
      "stageId": "rick-tenant-isolation-verification-stage1",
      "nightShiftBacklogIds": [
        "TI-D3"
      ],
      "remediationClass": "design_only",
      "rootCauseSignature": "hermes_shared_unscoped_json_jsonl_partition_design",
      "problemSignature": "stage605:ti-d3-hermes-partition-design",
      "affectedFiles": [
        "src/lib/rick-tenant-data-migration/partition-design.ts",
        "src/lib/rick-tenant-data-migration/json-partition.ts",
        "src/lib/rick-tenant-data-migration/jsonl-partition.ts",
        "src/lib/rick-tenant-data-migration/d3-facade.ts"
      ],
      "diagnostics": [
        "SHARED_UNSCOPED hermes stores",
        "LEGACY_UNBOUND partition design",
        "TI-D3 design-only"
      ],
      "openaiReviewId": "sup_016a21bcbe6700eb",
      "reviewedDiffHash": "f9cced52dcf877244db19cd02ec40cc436e865c50fde835f7f33119e33b7067e",
      "notes": "DESIGN_ONLY: DIRECTORY_PER_TENANT_PLUS_LEGACY_BUCKET. No live .hermes rewrite. TI-D6/C2B remain locked. Future rediscovery → ALREADY_COMPLETED unless REAL_REGRESSION with fresh failing smoke evidence."
    },
    {
      "fingerprintId": "fp-pr-151",
      "kind": "SENSITIVE_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 151,
      "mergeCommit": "172af89f8a741a8119d4c4aa0fffc11c27f4571a",
      "title": "TI-D4: ledger/idempotency design-only (Stage 605) (#151)",
      "taskIds": [
        "TI-D4"
      ],
      "stageId": "rick-tenant-isolation-verification-stage1",
      "nightShiftBacklogIds": [
        "TI-D4"
      ],
      "remediationClass": "design_only",
      "rootCauseSignature": "shared_unscoped_durable_ledger_idempotency_partition_design",
      "problemSignature": "stage605:ti-d4-ledger-idempotency-design",
      "affectedFiles": [
        "src/lib/rick-tenant-data-migration/ledger-design.ts",
        "src/lib/rick-tenant-data-migration/claim-namespace.ts",
        "src/lib/rick-tenant-data-migration/ledger-ops.ts",
        "src/lib/rick-tenant-data-migration/d4-facade.ts"
      ],
      "diagnostics": [
        "SHARED_UNSCOPED claims/processedKeys/recovery",
        "LEGACY_UNBOUND ledger namespace design",
        "TI-D4 design-only"
      ],
      "openaiReviewId": "sup_0ac31e98339b7ee8",
      "reviewedDiffHash": "9a715a0eaf87c57ac3e8a65dd1542efedcdbc27a085182d5040b58403753ded0",
      "notes": "DESIGN_ONLY: TENANT_PREFIXED_KEY_NAMESPACE_PLUS_LEGACY_UNBOUND_BUCKET. No live ledger/.hermes rewrite. TI-D5/D6/C2B remain locked. Future rediscovery → ALREADY_COMPLETED unless REAL_REGRESSION with fresh failing smoke evidence."
    },
    {
      "fingerprintId": "fp-pr-153",
      "kind": "SENSITIVE_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 153,
      "mergeCommit": "0d9762e33c1fb068d07c4bff724c1d9c205d85a4",
      "title": "TI-D5: historical reconciliation design-only (Stage 605) (#153)",
      "taskIds": [
        "TI-D5"
      ],
      "stageId": "rick-tenant-isolation-verification-stage1",
      "nightShiftBacklogIds": [
        "TI-D5"
      ],
      "remediationClass": "design_only",
      "rootCauseSignature": "historical_unbound_reconcile_disposition_evidence_design",
      "problemSignature": "stage605:ti-d5-historical-reconciliation-design",
      "affectedFiles": [
        "src/lib/rick-tenant-data-migration/reconcile-design.ts",
        "src/lib/rick-tenant-data-migration/evidence-model.ts",
        "src/lib/rick-tenant-data-migration/reconcile-ops.ts",
        "src/lib/rick-tenant-data-migration/d5-facade.ts"
      ],
      "diagnostics": [
        "LEGACY_UNBOUND default leave unbound",
        "evidence model no silent rick",
        "TI-D5 design-only"
      ],
      "openaiReviewId": "sup_9e39d10227479b8a",
      "reviewedDiffHash": "384691f72107fcd928e61baf684112c50b36a8c65565b419523fe39ae22f2fea",
      "notes": "DESIGN_ONLY: d5-historical-reconciliation-design-v1. No live app.db/.hermes/ledger mutation. TI-D6/C2B remain locked. Future rediscovery → ALREADY_COMPLETED unless REAL_REGRESSION with fresh failing smoke evidence."
    },
    {
      "fingerprintId": "fp-pr-155",
      "kind": "SENSITIVE_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 155,
      "mergeCommit": "acca61fe91d074c72b3ac8e3cb895f9389f01f60",
      "title": "TI-D6A: backup/markers only (Stage 605) (#155)",
      "taskIds": [
        "TI-D6A"
      ],
      "stageId": "rick-tenant-isolation-verification-stage1",
      "nightShiftBacklogIds": [
        "TI-D6A"
      ],
      "remediationClass": "backup_markers_only",
      "rootCauseSignature": "ti_d6a_backup_checksum_restore_copy_marker_infrastructure",
      "problemSignature": "stage605:ti-d6a-backup-markers",
      "affectedFiles": [
        "src/lib/rick-tenant-data-migration/backup-design.ts",
        "src/lib/rick-tenant-data-migration/backup-ops.ts",
        "src/lib/rick-tenant-data-migration/backup-markers.ts",
        "src/lib/rick-tenant-data-migration/d6a-facade.ts"
      ],
      "diagnostics": [
        "BACKUP_VERIFIED checksum match",
        "RESTORE_TARGET_IS_LIVE=NO",
        "D6B–E deny stubs"
      ],
      "openaiReviewId": "sup_4c8e069150ea0ddb",
      "reviewedDiffHash": "60599dc043b05e0baec6e171c5c9472a2eb0a2d88adf13ebfe0cdbbd30fd226c",
      "notes": "APPROVED_BACKUP_MARKERS_ONLY: d6a-backup-markers-v1. No schema DDL / Hermes repartition / ledger rewrite / historical bind. TI-D6B–E and C2B remain locked. Future rediscovery → ALREADY_COMPLETED unless REAL_REGRESSION with fresh failing smoke evidence."
    },
    {
      "fingerprintId": "fp-pr-158",
      "kind": "SENSITIVE_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 158,
      "mergeCommit": "dcecfa78922c20b49d7cae2d49aa8eb229e48879",
      "title": "TI-D6B: Control Center schema migration only (Stage 605) (#158)",
      "taskIds": [
        "TI-D6B"
      ],
      "stageId": "rick-tenant-isolation-verification-stage1",
      "nightShiftBacklogIds": [
        "TI-D6B"
      ],
      "remediationClass": "schema_migration_only",
      "rootCauseSignature": "ti_d6b_cc_app_db_schema_v2_to_v3_tenant_columns",
      "problemSignature": "stage605:ti-d6b-cc-schema",
      "affectedFiles": [
        "src/lib/rick-tenant-data-migration/d6b-ops.ts",
        "src/lib/rick-tenant-data-migration/d6b-facade.ts",
        "src/lib/rick-tenant-data-migration/d6b-preflight.ts",
        "control-center/migrations/index.js",
        "control-center/lib/db.js"
      ],
      "diagnostics": [
        "SCHEMA_VERSION_3_PRESENT",
        "NO_SILENT_RICK_BIND",
        "APPLICATION_VALIDATION_PLUS_SCHEMA_GATE"
      ],
      "openaiReviewId": "sup_50292945fdb39080",
      "reviewedDiffHash": "bb0bb427bb6d4a8c7c1db867651bcdd09d9add00643da11aed4fb344809299b5",
      "notes": "APPROVED_SCHEMA_MIGRATION_ONLY: d6b-schema-migration-v1. Live app.db v2→v3 executed post-merge. No Hermes repartition / ledger rewrite / historical bind. TI-D6C–E and C2B remain locked. Future rediscovery → ALREADY_COMPLETED unless REAL_REGRESSION with fresh failing smoke evidence."
    }
  ],
  "investigations": [
    {
      "fingerprintId": "fp-phase12-investigation",
      "kind": "INVESTIGATION_ONLY",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "taskIds": [
        "NS-P9-003-INVESTIGATION"
      ],
      "problemSignature": "stray_smoke:phase12_15_skip_to_phase_outdated_assertions",
      "rootCauseSignature": "FACTORY_STRAY_RE skip-to-phase still STRAY; smoke asserted non-STRAY",
      "remediationClass": "investigation",
      "affectedFiles": [
        "scripts/phase12-hybrid-smoke.ts",
        "scripts/phase13-autonomy-smoke.ts",
        "scripts/phase14-learn-smoke.ts",
        "scripts/phase14-capability-audit.ts",
        "scripts/phase15-command-smoke.ts"
      ],
      "diagnostics": [
        "smoke:phase12 FAIL skip-to-phase",
        "smoke:phase15 FAIL skip-to-phase"
      ],
      "fixStatus": "COMPLETED",
      "relatedPr": 143,
      "notes": "Investigation completed; fix completed via PR #143 (PR #114 SUPERSEDED / REPLACED_BY=143)."
    }
  ],
  "parkedHumanRefs": [
    "TI-D6C",
    "TI-C2B",
    "PR-65",
    "NS-P2-004",
    "NS-P9-002",
    "NS-P9-004",
    "NS-P17-003",
    "NS-P18-002"
  ],
  "completedPrs": [
    129,
    130,
    131,
    132,
    133,
    134,
    135,
    136,
    137,
    138,
    140,
    141,
    143,
    146,
    149,
    151,
    153,
    155,
    158
  ],
  "supersededPrs": [
    {
      "pr": 114,
      "status": "SUPERSEDED",
      "REPLACED_BY": 143,
      "CLOSED_SUPERSEDED_BY": 143,
      "title": "fix(night-shift): align phase12–15 skip-to-phase smoke with STRAY lock (#114)",
      "notes": "MIXED draft closed superseded by TEST_ONLY PR #143. History retained; do not rediscover as new work."
    }
  ],
  "reconciliationNote": "DAYTIME BOOKKEEPING: PR #158 TI-D6B CC SCHEMA MIGRATION COMPLETED (fp-pr-158; live v2→v3). PARKED_HUMAN: TI-D6B replaced by TI-D6C as next Stage 605 human wall; TI-D6C/D/E remain NOT_AUTHORIZED until named APPROVE; TI-D3–D6B fingerprints preserved; TI-C2B remains deferred. BOOKKEEPING_ONLY_RULE ACTIVE — do not fingerprint closeout-only bookkeeping PRs."
} as CompletedFingerprintRegistry;

function norm(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

function filesOverlap(a: string[] | undefined, b: string[] | undefined): boolean {
  if (!a?.length || !b?.length) return false;
  const set = new Set(a.map(norm));
  return b.some((f) => set.has(norm(f)));
}

function signatureHit(
  candidate: string | undefined,
  fingerprint: string | undefined,
): boolean {
  if (!candidate || !fingerprint) return false;
  const c = norm(candidate);
  const f = norm(fingerprint);
  return c === f || c.includes(f) || f.includes(c);
}

/** Match a discovery finding against completed fingerprints + investigations. */
export function matchDiscoveryAgainstCompleted(
  input: DiscoveryCandidateInput,
): DiscoveryDisposition {
  const parked = COMPLETED_FINGERPRINT_REGISTRY.parkedHumanRefs || [];
  if (input.taskId && parked.includes(input.taskId)) {
    return {
      disposition: "PARKED_HUMAN",
      matchedFingerprintId: null,
      detail: `taskId ${input.taskId} is parked human`,
    };
  }
  if (input.relatedPr && parked.includes(`PR-${input.relatedPr}`)) {
    return {
      disposition: "PARKED_HUMAN",
      matchedFingerprintId: null,
      detail: `PR ${input.relatedPr} is parked human`,
    };
  }

  const superseded = COMPLETED_FINGERPRINT_REGISTRY.supersededPrs || [];
  if (input.relatedPr && input.provesRegression !== true) {
    const sup = superseded.find((s) => s.pr === input.relatedPr);
    if (sup) {
      return {
        disposition: "ALREADY_COMPLETED",
        matchedFingerprintId: `fp-pr-${sup.REPLACED_BY}`,
        detail: `PR #${sup.pr} SUPERSEDED / REPLACED_BY=${sup.REPLACED_BY}`,
        originalCompletedTask: `PR-${sup.REPLACED_BY}`,
      };
    }
  }

  // Fast path: taskId index (behavior-equivalent when not proving regression)
  if (input.taskId && input.provesRegression !== true) {
    const hit = taskIdIndex().get(input.taskId);
    if (hit && !hit.startsWith("parked:")) {
      const fp = COMPLETED_FINGERPRINT_REGISTRY.fingerprints.find(
        (f) => f.fingerprintId === hit,
      );
      if (fp && fp.ELIGIBLE_FOR_REDISCOVERY !== true) {
        return {
          disposition: "ALREADY_COMPLETED",
          matchedFingerprintId: fp.fingerprintId,
          detail: `Matched completed PR #${fp.pr} via taskId index (${fp.mergeCommit?.slice(0, 12)})`,
          originalCompletedTask: fp.taskIds?.[0] || `PR-${fp.pr}`,
        };
      }
    }
  }

  for (const inv of COMPLETED_FINGERPRINT_REGISTRY.investigations || []) {
    const sig =
      signatureHit(input.problemSignature, inv.problemSignature) ||
      signatureHit(input.rootCauseSignature, inv.rootCauseSignature) ||
      (input.diagnostics || []).some((d) =>
        (inv.diagnostics || []).some((x) => signatureHit(d, x)),
      ) ||
      filesOverlap(input.affectedFiles, inv.affectedFiles);
    if (sig) {
      if (inv.fixStatus && inv.fixStatus !== "COMPLETED") {
        return {
          disposition: "PARKED_HUMAN",
          matchedFingerprintId: inv.fingerprintId,
          detail: `Investigation completed; fix status=${inv.fixStatus}`,
          originalCompletedTask: inv.taskIds?.[0] || inv.fingerprintId,
        };
      }
      // Fix completed — prefer merged fingerprint (supports REAL_REGRESSION).
      if (input.provesRegression === true) {
        continue;
      }
      const replacement = COMPLETED_FINGERPRINT_REGISTRY.fingerprints.find(
        (f) =>
          f.pr &&
          (signatureHit(input.problemSignature, f.problemSignature) ||
            signatureHit(input.rootCauseSignature, f.rootCauseSignature) ||
            filesOverlap(input.affectedFiles, f.affectedFiles)),
      );
      if (replacement) {
        return {
          disposition: "ALREADY_COMPLETED",
          matchedFingerprintId: replacement.fingerprintId,
          detail: `Matched completed PR #${replacement.pr} (investigation closed)`,
          originalCompletedTask: replacement.taskIds?.[0] || `PR-${replacement.pr}`,
        };
      }
      return {
        disposition: "ALREADY_COMPLETED",
        matchedFingerprintId: inv.fingerprintId,
        detail: "Investigation already completed",
        originalCompletedTask: inv.taskIds?.[0] || inv.fingerprintId,
      };
    }
  }

  for (const fp of COMPLETED_FINGERPRINT_REGISTRY.fingerprints) {
    if (fp.ELIGIBLE_FOR_REDISCOVERY === true) continue;
    const bySig =
      signatureHit(input.problemSignature, fp.problemSignature) ||
      signatureHit(input.rootCauseSignature, fp.rootCauseSignature);
    const byDiag = (input.diagnostics || []).some((d) =>
      (fp.diagnostics || []).some((x) => signatureHit(d, x)),
    );
    const byFiles = filesOverlap(input.affectedFiles, fp.affectedFiles);
    const byTask =
      !!input.taskId && (fp.taskIds || []).includes(input.taskId);
    const byPr = !!input.relatedPr && fp.pr === input.relatedPr;

    if (!(bySig || byDiag || (byFiles && (bySig || byDiag || byTask)) || byTask || byPr)) {
      continue;
    }

    if (input.provesRegression === true) {
      return {
        disposition: "REAL_REGRESSION",
        matchedFingerprintId: fp.fingerprintId,
        detail: "Completed fingerprint matched but current evidence proves regression",
        originalCompletedTask: fp.taskIds?.[0] || `PR-${fp.pr}`,
        recurrenceReason: input.recurrenceReason || "unspecified",
        currentEvidence: input.currentEvidence || null,
      };
    }

    return {
      disposition: "ALREADY_COMPLETED",
      matchedFingerprintId: fp.fingerprintId,
      detail: `Matched completed PR #${fp.pr} (${fp.mergeCommit?.slice(0, 12)})`,
      originalCompletedTask: fp.taskIds?.[0] || `PR-${fp.pr}`,
    };
  }

  if (input.alreadyActiveTaskId) {
    return {
      disposition: "ALREADY_ACTIVE",
      matchedFingerprintId: null,
      detail: `Already active as ${input.alreadyActiveTaskId}`,
    };
  }

  if (!input.problemSignature && !input.rootCauseSignature && !input.affectedFiles?.length) {
    return { disposition: "NO_ACTION", matchedFingerprintId: null, detail: "empty candidate" };
  }

  return {
    disposition: "NEW_ORDINARY_CANDIDATE",
    matchedFingerprintId: null,
    detail: "No completed fingerprint match",
  };
}

export function listActiveOrdinaryBacklogIds(
  items: Array<{ taskId: string; status: string; classification?: string }>,
): string[] {
  const terminal = new Set([
    "COMPLETE",
    "COMPLETED",
    "PASS",
    "CLOSED_OUT",
    "MERGED",
    "DONE",
  ]);
  return items
    .filter((i) => !terminal.has(String(i.status).toUpperCase()))
    .filter((i) => String(i.classification || "").toUpperCase() === "ORDINARY_DEVELOPMENT")
    .filter((i) => String(i.status).toUpperCase() !== "PARKED")
    .map((i) => i.taskId);
}

/**
 * Precompute taskId → fingerprintId (behavior-equivalent fast path).
 * Parked refs map to `parked:<ref>`.
 */
export function buildTaskIdFingerprintIndex(): Map<string, string> {
  const map = new Map<string, string>();
  for (const fp of COMPLETED_FINGERPRINT_REGISTRY.fingerprints) {
    if (fp.ELIGIBLE_FOR_REDISCOVERY === true) continue;
    for (const id of fp.taskIds || []) {
      if (!map.has(id)) map.set(id, fp.fingerprintId);
    }
  }
  for (const ref of COMPLETED_FINGERPRINT_REGISTRY.parkedHumanRefs || []) {
    if (!map.has(ref)) map.set(ref, `parked:${ref}`);
  }
  return map;
}

let _taskIdIndex: Map<string, string> | null = null;

function taskIdIndex(): Map<string, string> {
  if (!_taskIdIndex) _taskIdIndex = buildTaskIdFingerprintIndex();
  return _taskIdIndex;
}

/** Test helper — clear memoized index after registry mutations in fixtures. */
export function __resetTaskIdFingerprintIndexForTests(): void {
  _taskIdIndex = null;
}
