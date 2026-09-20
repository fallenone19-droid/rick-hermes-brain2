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
  "updatedAt": "2026-09-20T23:20:00.000Z",
  "sourceSession": "night-shift__2026-09-20T23-17-27Z",
  "completedPrRange": [
    129,
    312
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
      "title": "chore(night-shift): retire #129–#138 from active plan; add discovery guard (#141)",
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
    },
    {
      "fingerprintId": "fp-pr-161",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 161,
      "mergeCommit": "83bffd7fae386ad3eedd0f40430bfb60b2adf1b0",
      "title": "feat(night-shift): session controller, spawn gate, leases, failure fixtures (NS-P19-001) (#161)",
      "taskIds": [
        "NS-P19-001",
        "NS-PR-161"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P19-001",
        "NS-PR-161"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-161",
      "problemSignature": "night_shift:ns-p19-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_161"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-162",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 162,
      "mergeCommit": "646262afca9c070a53117d50ccb7a1ba6daac57c",
      "title": "feat(night-shift): hash-binding + CC Night Shift observability (NS-P20-001) (#162)",
      "taskIds": [
        "NS-P20-001",
        "NS-PR-162"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P20-001",
        "NS-PR-162"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-162",
      "problemSignature": "night_shift:ns-p20-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_162"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-163",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 163,
      "mergeCommit": "33a0b72ff5c0c59f55278b444ef2b01db6f89c5c",
      "title": "feat(night-shift): pipeline reliability, discovery perf, runbook (NS-P21-001) (#163)",
      "taskIds": [
        "NS-P21-001",
        "NS-PR-163"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P21-001",
        "NS-PR-163"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-163",
      "problemSignature": "night_shift:ns-p21-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_163"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-164",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 164,
      "mergeCommit": "9eb2b478a167d742e1e0b651637b52bd546ac1eb",
      "title": "chore(night-shift): fingerprint mirror sync + state consistency audit (NS-P22-001) (#164)",
      "taskIds": [
        "NS-P22-001",
        "NS-PR-164"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P22-001",
        "NS-PR-164"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-164",
      "problemSignature": "night_shift:ns-p22-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_164"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-165",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 165,
      "mergeCommit": "80c9f2046c6a180003fde0704cd48e8f060581be",
      "title": "docs(night-shift): Multi-Agent System Completion read-only inventory (NS-P23-001) (#165)",
      "taskIds": [
        "NS-P23-001",
        "NS-PR-165"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P23-001",
        "NS-PR-165"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-165",
      "problemSignature": "night_shift:ns-p23-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_165"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-166",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 166,
      "mergeCommit": "9d444db148c7c92cbd20427eaafa0a4ccb2452bd",
      "title": "feat(night-shift): wire discovery guard into continuous controller (NS-P24) (#166)",
      "taskIds": [
        "NS-P24-001",
        "NS-PR-166"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P24-001",
        "NS-PR-166"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-166",
      "problemSignature": "night_shift:ns-p24-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_166"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-167",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 167,
      "mergeCommit": "467a1d99bb6117b9bb41ede316e31e957fb7156a",
      "title": "fix(night-shift): park-continue + reliability hardening (NS-P25) (#167)",
      "taskIds": [
        "NS-P25-001",
        "NS-PR-167"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P25-001",
        "NS-PR-167"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-167",
      "problemSignature": "night_shift:ns-p25-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_167"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-168",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 168,
      "mergeCommit": "7a5cc1c97233a16b93aab5fb671e974b5aa93d5c",
      "title": "feat(night-shift): wire failure fixtures to session recovery (NS-P26) (#168)",
      "taskIds": [
        "NS-P26-001",
        "NS-PR-168"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P26-001",
        "NS-PR-168"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-168",
      "problemSignature": "night_shift:ns-p26-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_168"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-169",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 169,
      "mergeCommit": "8952f44bd16c584d71a7caba2dd39671069fb1fe",
      "title": "feat(night-shift): pipeline repair resume to DONE (NS-P27) (#169)",
      "taskIds": [
        "NS-P27-001",
        "NS-PR-169"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P27-001",
        "NS-PR-169"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-169",
      "problemSignature": "night_shift:ns-p27-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_169"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-170",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 170,
      "mergeCommit": "e40eed64bb0860804a231ad97d3848cd5fcd672e",
      "title": "chore(night-shift): sync session/backlog observability (NS-P28) (#170)",
      "taskIds": [
        "NS-P28-001",
        "NS-PR-170"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P28-001",
        "NS-PR-170"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-170",
      "problemSignature": "night_shift:ns-p28-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_170"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-171",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 171,
      "mergeCommit": "ae270508ea3f7b6c112d95877cee692b12863b96",
      "title": "feat(night-shift): durable session persist + crash reclaim (NS-P29) (#171)",
      "taskIds": [
        "NS-P29-001",
        "NS-PR-171"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P29-001",
        "NS-PR-171"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-171",
      "problemSignature": "night_shift:ns-p29-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_171"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-172",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 172,
      "mergeCommit": "0bd7680bbed0a5cab0b7fce65c8d327586990ecb",
      "title": "test(night-shift): lease heartbeat + non-owner release guards (NS-P30) (#172)",
      "taskIds": [
        "NS-P30-001",
        "NS-PR-172"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P30-001",
        "NS-PR-172"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-172",
      "problemSignature": "night_shift:ns-p30-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_172"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-173",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 173,
      "mergeCommit": "e19c7e39cd0d2d313247c3795dbb70782f416f2d",
      "title": "fix(night-shift): discard partial temp on write failure (NS-P31) (#173)",
      "taskIds": [
        "NS-P31-001",
        "NS-PR-173"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P31-001",
        "NS-PR-173"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-173",
      "problemSignature": "night_shift:ns-p31-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_173"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-174",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 174,
      "mergeCommit": "662090d151348754ca7f1b053975e063726c1936",
      "title": "docs(night-shift): runbook recovery/persist/pipeline accuracy (NS-P32) (#174)",
      "taskIds": [
        "NS-P32-001",
        "NS-PR-174"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P32-001",
        "NS-PR-174"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-174",
      "problemSignature": "night_shift:ns-p32-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_174"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-175",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 175,
      "mergeCommit": "4b8093f042f8cb45f6fe6182efe999face873558",
      "title": "fix(night-shift): admitCandidate uses spawn-gate-with-leases (NS-P33) (#175)",
      "taskIds": [
        "NS-P33-001",
        "NS-PR-175"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P33-001",
        "NS-PR-175"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-175",
      "problemSignature": "night_shift:ns-p33-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_175"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-176",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 176,
      "mergeCommit": "e54b370371c6350a4d3854cbd0ecf7db759bb149",
      "title": "chore(night-shift): drop unused spawn-gate import + ledger (NS-P34) (#176)",
      "taskIds": [
        "NS-P34-001",
        "NS-PR-176"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P34-001",
        "NS-PR-176"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-176",
      "problemSignature": "night_shift:ns-p34-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_176"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-177",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 177,
      "mergeCommit": "81f1fdded636f4c430368dd490b7776aa63b7bdc",
      "title": "feat(night-shift): reclaimAbandonedWorkersAndPersist hook (NS-P35) (#177)",
      "taskIds": [
        "NS-P35-001",
        "NS-PR-177"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P35-001",
        "NS-PR-177"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-177",
      "problemSignature": "night_shift:ns-p35-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_177"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-178",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 178,
      "mergeCommit": "6c5147dcc5faaba8b72cc64732eef8f972c8af0f",
      "title": "test(night-shift): transitionLeaseState EXPIRED reclaim path (NS-P36) (#178)",
      "taskIds": [
        "NS-P36-001",
        "NS-PR-178"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P36-001",
        "NS-PR-178"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-178",
      "problemSignature": "night_shift:ns-p36-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_178"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-179",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 179,
      "mergeCommit": "952a2fce6d01e8e2e114be4236dc6b1ec1c5249f",
      "title": "feat(night-shift): bindingVerdictReceiptDigest provenance helper (NS-P37) (#179)",
      "taskIds": [
        "NS-P37-001",
        "NS-PR-179"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P37-001",
        "NS-PR-179"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-179",
      "problemSignature": "night_shift:ns-p37-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_179"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-180",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 180,
      "mergeCommit": "2b37434d650cac1549c1c877dd6173fd708858bb",
      "title": "fix(night-shift): block sensitive repair-resume auto path (NS-P38) (#180)",
      "taskIds": [
        "NS-P38-001",
        "NS-PR-180"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P38-001",
        "NS-PR-180"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-180",
      "problemSignature": "night_shift:ns-p38-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_180"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-181",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 181,
      "mergeCommit": "74b5fd9cf90e8ece0a41943576066a760e1cef1c",
      "title": "chore(night-shift): sync backlog/session through NS-P38 (NS-P39) (#181)",
      "taskIds": [
        "NS-P38-001",
        "NS-PR-181"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P38-001",
        "NS-PR-181"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-181",
      "problemSignature": "night_shift:ns-p38-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_181"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-182",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 182,
      "mergeCommit": "8a3cd62de7dfeb85dba81984f4f85b7e0718bdb7",
      "title": "fix(night-shift): reclaim expired leases before admit (NS-P40) (#182)",
      "taskIds": [
        "NS-P40-001",
        "NS-PR-182"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P40-001",
        "NS-PR-182"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-182",
      "problemSignature": "night_shift:ns-p40-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_182"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-183",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 183,
      "mergeCommit": "68617d87ea9e1238435825a563cd131fff5fe619",
      "title": "fix(night-shift): Control Center obs parity with status model (NS-P41) (#183)",
      "taskIds": [
        "NS-P41-001",
        "NS-PR-183"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P41-001",
        "NS-PR-183"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-183",
      "problemSignature": "night_shift:ns-p41-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_183"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-184",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 184,
      "mergeCommit": "faa2f9847ffdd9fd3696f2c9d9ac0dc73e78743b",
      "title": "fix(night-shift): harden failure-mode recovery soft paths (NS-P42) (#184)",
      "taskIds": [
        "NS-P42-001",
        "NS-PR-184"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P42-001",
        "NS-PR-184"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-184",
      "problemSignature": "night_shift:ns-p42-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_184"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-185",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 185,
      "mergeCommit": "9081e32b529df56692651011549aad09418d9854",
      "title": "feat(night-shift): bridge pipeline failures to session recovery (NS-P43) (#185)",
      "taskIds": [
        "NS-P43-001",
        "NS-PR-185"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P43-001",
        "NS-PR-185"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-185",
      "problemSignature": "night_shift:ns-p43-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_185"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-186",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 186,
      "mergeCommit": "9ade4dbcc9455801aff4729b0cc3090379c21efd",
      "title": "fix(night-shift): sync Hermes↔session state mirrors (NS-P44) (#186)",
      "taskIds": [
        "NS-P44-001",
        "NS-PR-186"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P44-001",
        "NS-PR-186"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-186",
      "problemSignature": "night_shift:ns-p44-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_186"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-187",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 187,
      "mergeCommit": "71f67f1e57fc1e948aa8db46fbff9cae5e9f98cc",
      "title": "refactor(night-shift): drop deprecated buildTaskIdIndex (NS-P45) (#187)",
      "taskIds": [
        "NS-P45-001",
        "NS-PR-187"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P45-001",
        "NS-PR-187"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-187",
      "problemSignature": "night_shift:ns-p45-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_187"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-188",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 188,
      "mergeCommit": "2a8296ec252ac761b26bab4d1f9104c5d2698781",
      "title": "docs(stage605): TI-D6C packet completeness read-only audit (NS-P46) (#188)",
      "taskIds": [
        "NS-P46-001",
        "NS-PR-188"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P46-001",
        "NS-PR-188"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-188",
      "problemSignature": "night_shift:ns-p46-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_188"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-189",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 189,
      "mergeCommit": "c89bc193aff62d44b8b452b3381da9c84f68e912",
      "title": "docs(night-shift): refresh Multi-Agent inventory flags (NS-P47) (#189)",
      "taskIds": [
        "NS-P47-001",
        "NS-PR-189"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P47-001",
        "NS-PR-189"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-189",
      "problemSignature": "night_shift:ns-p47-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_189"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-190",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 190,
      "mergeCommit": "a0cd019282e86bf2f89ecd55cc7419a24a0bc858",
      "title": "chore(night-shift): structural obs smokes + drop obsolete P23 review (NS-P48) (#190)",
      "taskIds": [
        "NS-P48-001",
        "NS-PR-190"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P48-001",
        "NS-PR-190"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-190",
      "problemSignature": "night_shift:ns-p48-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_190"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-191",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 191,
      "mergeCommit": "86064209d1be4ecf50dc2f433b61cc2a6692a23f",
      "title": "fix(workers): align registry allowedTools with tools.ts names (NS-P49) (#191)",
      "taskIds": [
        "NS-P49-001",
        "NS-PR-191"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P49-001",
        "NS-PR-191"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-191",
      "problemSignature": "night_shift:ns-p49-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_191"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-192",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 192,
      "mergeCommit": "c816d50049ce916559875384ea34141e8725bbe7",
      "title": "fix(autonomy): align consequence vault tool name with tools.ts (NS-P50) (#192)",
      "taskIds": [
        "NS-P50-001",
        "NS-PR-192"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P50-001",
        "NS-PR-192"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-192",
      "problemSignature": "night_shift:ns-p50-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_192"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-193",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 193,
      "mergeCommit": "5fd79cf9848a833b23358af9027cd73e0359bbe5",
      "title": "fix(night-shift): align completedPrRange with fp-pr-158 (NS-P51) (#193)",
      "taskIds": [
        "NS-P51-001",
        "NS-PR-193"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P51-001",
        "NS-PR-193"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-193",
      "problemSignature": "night_shift:ns-p51-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_193"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-194",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 194,
      "mergeCommit": "d1526fcad33fecdaa2178b8c3819d5656b354628",
      "title": "feat(night-shift): expose completedPrRange + recordActiveWorkMs (NS-P52) (#194)",
      "taskIds": [
        "NS-P52-001",
        "NS-PR-194"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P52-001",
        "NS-PR-194"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-194",
      "problemSignature": "night_shift:ns-p52-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_194"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-195",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 195,
      "mergeCommit": "0f46ef65e6d1a4ac33b97614d8c1af61f2264ea6",
      "title": "feat(night-shift): crash checkpoint failure fixtures (NS-P53) (#195)",
      "taskIds": [
        "NS-P53-001",
        "NS-PR-195"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P53-001",
        "NS-PR-195"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-195",
      "problemSignature": "night_shift:ns-p53-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_195"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-196",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 196,
      "mergeCommit": "9ab40a600708b491102da7a8e9eb58c1c3ab9215",
      "title": "feat(night-shift): durable discovery-guard perf baseline (NS-P54) (#196)",
      "taskIds": [
        "NS-P54-001",
        "NS-PR-196"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P54-001",
        "NS-PR-196"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-196",
      "problemSignature": "night_shift:ns-p54-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_196"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-197",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 197,
      "mergeCommit": "651448fed9b0b14506a2e59d1169630bea9951e6",
      "title": "docs(night-shift): perf baseline runbook + state consistency audit (NS-P55) (#197)",
      "taskIds": [
        "NS-P55-001",
        "NS-PR-197"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P55-001",
        "NS-PR-197"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-197",
      "problemSignature": "night_shift:ns-p55-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_197"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-198",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 198,
      "mergeCommit": "98134e7a91b05b61a9a1122f26ea959efff3e8c9",
      "title": "feat(night-shift): expose tip-stack fields on status + CC (NS-P56) (#198)",
      "taskIds": [
        "NS-P56-001",
        "NS-PR-198"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P56-001",
        "NS-PR-198"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-198",
      "problemSignature": "night_shift:ns-p56-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_198"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-199",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 199,
      "mergeCommit": "feca8c183c6a3dd529e814829b8d41759aaccff2",
      "title": "docs(night-shift): tip-stack fields in runbook observability (NS-P57) (#199)",
      "taskIds": [
        "NS-P57-001",
        "NS-PR-199"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P57-001",
        "NS-PR-199"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-199",
      "problemSignature": "night_shift:ns-p57-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_199"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-200",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 200,
      "mergeCommit": "59a21a764e5a15f71ee7eb3a73561f22c0276f3f",
      "title": "test(night-shift): session-obs-sync asserts tip-stack fields (NS-P58) (#200)",
      "taskIds": [
        "NS-P58-001",
        "NS-PR-200"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P58-001",
        "NS-PR-200"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-200",
      "problemSignature": "night_shift:ns-p58-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_200"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-201",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 201,
      "mergeCommit": "9afb3afec664627fcaea5941dfe343bff52d34ab",
      "title": "fix(night-shift): NO-IDLE park→fallback + hermes mirror after stack clear (NS-P59) (#201)",
      "taskIds": [
        "NS-P59-001",
        "NS-PR-201"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P59-001",
        "NS-PR-201"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-201",
      "problemSignature": "night_shift:ns-p59-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_201"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-203",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 203,
      "mergeCommit": "1873e43eaca3d5bd1c894999e281b4e856cbf91e",
      "title": "fix(night-shift): post-block auto-resume + 10h gate (NS-P61) (#203)",
      "taskIds": [
        "NS-P61-001",
        "NS-PR-203"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P61-001",
        "NS-PR-203"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-203",
      "problemSignature": "night_shift:ns-p61-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_203"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-205",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 205,
      "mergeCommit": "a6cf1863482ed71051d1f1b720254e4c65d23901",
      "title": "test(night-shift): clean reset + cross-process continuity proof (#205)",
      "taskIds": [
        "NS-P64-001",
        "NS-P62-001",
        "NS-P66-001",
        "NS-PR-205"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P64-001",
        "NS-P62-001",
        "NS-P66-001",
        "NS-PR-205"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-205",
      "problemSignature": "night_shift:ns-p64-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_205"
      ],
      "notes": "NS-P65 guard: clean reset + cross-process continuity (#205) covers NS-P62/P64/P66 shipped work"
    },
    {
      "fingerprintId": "fp-pr-206",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 206,
      "mergeCommit": "48c3e45412454b8cba4b0345d5a0c47134a284cb",
      "title": "docs(night-shift): NS-P71 restart-trigger inventory + DISARMED continuation receipts (#206)",
      "taskIds": [
        "NS-P71-PREP-001",
        "NS-PR-206"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P71-PREP-001",
        "NS-PR-206"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-206",
      "problemSignature": "night_shift:ns-p71-prep-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_206"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-207",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 207,
      "mergeCommit": "286fea766768a0599d6b3cd5d73b43e79c7ccf70",
      "title": "feat(night-shift): NS-P71 one-shot timer arm scripts + APPROVE stamp (#207)",
      "taskIds": [
        "NS-P71-001",
        "NS-PR-207"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P71-001",
        "NS-PR-207"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-207",
      "problemSignature": "night_shift:ns-p71-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_207"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-208",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 208,
      "mergeCommit": "ef31b461eb3c54455403f1cb432af26bad4d2328",
      "title": "feat(night-shift): NS-P63 activeWorkMs live agent/pipeline write path (#208)",
      "taskIds": [
        "NS-P63-001",
        "NS-PR-208"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P63-001",
        "NS-PR-208"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-208",
      "problemSignature": "night_shift:ns-p63-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_208"
      ],
      "notes": "NS-P65 rediscovery guard — ordinary Night Shift #161–#208 (closeout stamps #202/#204 excluded)"
    },
    {
      "fingerprintId": "fp-pr-209",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 209,
      "mergeCommit": "132754ea5960694d0c8050013bb94409157e2653",
      "title": "feat(night-shift): NS-P65 fingerprint rediscovery guard #161–#208 (#209)",
      "taskIds": [
        "NS-P65-001",
        "NS-PR-209"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P65-001",
        "NS-PR-209"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-209",
      "problemSignature": "night_shift:ns-p65-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_209"
      ],
      "notes": "NS-P70 fingerprint catch-up after session merges #209–#213"
    },
    {
      "fingerprintId": "fp-pr-210",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 210,
      "mergeCommit": "0e2f28771da26ffbff1a12c5c2fe2d023d561025",
      "title": "feat(night-shift): NS-P67 Hermes SESSION mirror + smoke harden (#210)",
      "taskIds": [
        "NS-P67-001",
        "NS-PR-210"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P67-001",
        "NS-PR-210"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-210",
      "problemSignature": "night_shift:ns-p67-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_210"
      ],
      "notes": "NS-P70 fingerprint catch-up after session merges #209–#213"
    },
    {
      "fingerprintId": "fp-pr-211",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 211,
      "mergeCommit": "ad75098af9754d5a07b2cf0a7a21c86bee788545",
      "title": "feat(night-shift): NS-P68 CC continuity observability (#211)",
      "taskIds": [
        "NS-P68-001",
        "NS-PR-211"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P68-001",
        "NS-PR-211"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-211",
      "problemSignature": "night_shift:ns-p68-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_211"
      ],
      "notes": "NS-P70 fingerprint catch-up after session merges #209–#213"
    },
    {
      "fingerprintId": "fp-pr-213",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 213,
      "mergeCommit": "6937c7eaaa07a6431836664abbab8ff46abd8899",
      "title": "feat(night-shift): NS-P69 tip-hash helper for OpenAI hash-binding (#213)",
      "taskIds": [
        "NS-P69-001",
        "NS-PR-213"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P69-001",
        "NS-PR-213"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-213",
      "problemSignature": "night_shift:ns-p69-001",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_213"
      ],
      "notes": "NS-P70 fingerprint catch-up after session merges #209–#213"
    },
    {
      "fingerprintId": "fp-pr-214",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 214,
      "mergeCommit": "7004d841aadcfdb97b19fc85bd2eab9406e39f2f",
      "title": "feat(night-shift): NS-P70 state consistency audit + fingerprint catch-up (#214)",
      "taskIds": [
        "NS-P70-001",
        "NS-PR-214"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P70-001",
        "NS-PR-214"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-214",
      "problemSignature": "night_shift:ns-p70-001-state-consistency",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_214"
      ],
      "notes": "NS-P74 fingerprint catch-up #214–#216"
    },
    {
      "fingerprintId": "fp-pr-215",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 215,
      "mergeCommit": "a21854051f54b0f39000ecb40d95f494cb82a9a7",
      "title": "docs(night-shift): NS-P72 Stage 605 read-only TI-D6C prep refresh (#215)",
      "taskIds": [
        "NS-P72-001",
        "NS-PR-215"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P72-001",
        "NS-PR-215"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-215",
      "problemSignature": "night_shift:ns-p72-001-stage605-readonly",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_215"
      ],
      "notes": "NS-P74 fingerprint catch-up #214–#216"
    },
    {
      "fingerprintId": "fp-pr-216",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 216,
      "mergeCommit": "7a92d2c20e2e520dec04cf77ed76f9e809703112",
      "title": "docs(night-shift): NS-P73 Multi-Agent read-only inventory refresh (#216)",
      "taskIds": [
        "NS-P73-001",
        "NS-PR-216"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P73-001",
        "NS-PR-216"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-216",
      "problemSignature": "night_shift:ns-p73-001-multiagent-inventory",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_216"
      ],
      "notes": "NS-P74 fingerprint catch-up #214–#216"
    },
    {
      "fingerprintId": "fp-pr-217",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 217,
      "mergeCommit": "5e406300689b44ddb589d13394b41d6fad97b4e7",
      "title": "feat(night-shift): NS-P74 fingerprint catch-up #214–#216 (#217)",
      "taskIds": [
        "NS-P74-001",
        "NS-PR-217"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P74-001",
        "NS-PR-217"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-217",
      "problemSignature": "night_shift:ns-p74-001-fingerprint-catchup",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_217"
      ],
      "notes": "NS-P76 fingerprint catch-up #217–#219"
    },
    {
      "fingerprintId": "fp-pr-218",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 218,
      "mergeCommit": "d7930fbaea5898570a56b3b34f4627a6a44d12e8",
      "title": "chore(night-shift): persist session + one-shot continuation for NS-P75 (#218)",
      "taskIds": [
        "NS-CONTINUE-P75",
        "NS-PR-218"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-CONTINUE-P75",
        "NS-PR-218"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-218",
      "problemSignature": "night_shift:session-continue-p75",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_218"
      ],
      "notes": "NS-P76 fingerprint catch-up #217–#219"
    },
    {
      "fingerprintId": "fp-pr-219",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 219,
      "mergeCommit": "f803d754e775ad0bbcf8609cfbf61b85c9b8c89a",
      "title": "feat(night-shift): NS-P75 session currentTaskId sync on start/complete (#219)",
      "taskIds": [
        "NS-P75-001",
        "NS-PR-219"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P75-001",
        "NS-PR-219"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-219",
      "problemSignature": "night_shift:ns-p75-001-current-taskid-sync",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_219"
      ],
      "notes": "NS-P76 fingerprint catch-up #217–#219"
    },
    {
      "fingerprintId": "fp-pr-220",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 220,
      "mergeCommit": "39bad352f35ba962a57d23d12a2e1f42d49f0a76",
      "title": "feat(night-shift): NS-P76 fingerprint catch-up #217–#219 (#220)",
      "taskIds": [
        "NS-P76-001",
        "NS-PR-220"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P76-001",
        "NS-PR-220"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-220",
      "problemSignature": "night_shift:ns-p76-001-fingerprint-catchup",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_220"
      ],
      "notes": "NS-P77 fingerprint catch-up #220"
    },
    {
      "fingerprintId": "fp-pr-225",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 225,
      "mergeCommit": "94a35e6c8fc15a7339282de9b7ddb5a145e8d1a8",
      "title": "feat(night-shift): NS-P80 lease heartbeat on live progress path (#225)",
      "taskIds": [
        "NS-P80-001",
        "NS-PR-225"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-P80-001",
        "NS-PR-225"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-225",
      "problemSignature": "night_shift:ns-p80-001-lease-heartbeat",
      "affectedFiles": [],
      "diagnostics": [
        "merged_pr_225"
      ],
      "notes": "Morning closeout durable fingerprint for current task NS-P80; #221–#224 catch-up deferred to morning restart"
    },
    {
      "fingerprintId": "fp-pr-228",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 228,
      "mergeCommit": "80d6c80b0aefdf64a68589ff445e8edb66b52db0",
      "title": "fix(night-shift): interval-union activeWorkMs; reject fabricated deltas (#228)",
      "taskIds": [
        "NS-AW-ACCOUNTING-REPAIR",
        "NS-PR-228"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-AW-ACCOUNTING-REPAIR",
        "NS-PR-228"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:pr-228",
      "problemSignature": "night_shift:active-work-interval-union-accounting-repair",
      "affectedFiles": [
        "src/lib/rick-night-shift/active-work-accounting.ts",
        "src/lib/rick-night-shift/session-controller.ts"
      ],
      "diagnostics": [
        "merged_pr_228",
        "openai_sup_98e96dabf0cd7e96"
      ],
      "notes": "Daytime repair: interval-union activeWorkMs; fabricated deltas rejected; historical ORIGINAL preserved"
    },
    {
      "fingerprintId": "fp-pr-304",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 304,
      "mergeCommit": "ec54cb893e89b9cae4fa961ec446651a1fbb7da2",
      "title": "feat(runtime): Discord identity install pending + Windows verifier (#304)",
      "taskIds": [
        "NS-DISCORD-IDENTITY-304",
        "NS-PR-304"
      ],
      "stageId": "canonical-repo-runtime-integration",
      "nightShiftBacklogIds": [
        "NS-DISCORD-IDENTITY-304",
        "NS-PR-304"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "runtime:discord-identity-sync-304",
      "problemSignature": "canonical_runtime:discord_identity_install_pending_windows_verifier",
      "affectedFiles": [
        "scripts/rick-canonical-repo-runtime-discord-identity-sync-smoke.ts"
      ],
      "diagnostics": [
        "merged_pr_304",
        "discord_identity_sync"
      ],
      "notes": "Stage 1 Discord identity path; walls preserved; Multi-Agent NOT STARTED"
    },
    {
      "fingerprintId": "fp-pr-305",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 305,
      "mergeCommit": "f79e3863dee909680e8648b7b02ec2467ca43e71",
      "title": "fix(runtime): Discord verifier packaging via control-center/lib (#305)",
      "taskIds": [
        "NS-DISCORD-VERIFIER-305",
        "NS-PR-305"
      ],
      "stageId": "canonical-repo-runtime-integration",
      "nightShiftBacklogIds": [
        "NS-DISCORD-VERIFIER-305",
        "NS-PR-305"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "runtime:discord-verifier-packaging-305",
      "problemSignature": "canonical_runtime:discord_verifier_packaging_control_center_lib",
      "affectedFiles": [
        "scripts/rick-canonical-repo-runtime-discord-verifier-packaging-smoke.ts"
      ],
      "diagnostics": [
        "merged_pr_305"
      ],
      "notes": "Discord verifier packaging repair"
    },
    {
      "fingerprintId": "fp-pr-306",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 306,
      "mergeCommit": "3edd08a0c75cf404207b2c175855c770f10994cf",
      "title": "feat(runtime): Windows Discord live-activate promote tool (#306)",
      "taskIds": [
        "NS-DISCORD-LIVE-ACTIVATE-306",
        "NS-PR-306"
      ],
      "stageId": "canonical-repo-runtime-integration",
      "nightShiftBacklogIds": [
        "NS-DISCORD-LIVE-ACTIVATE-306",
        "NS-PR-306"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "runtime:discord-live-activate-306",
      "problemSignature": "canonical_runtime:windows_discord_live_activate_promote",
      "affectedFiles": [
        "scripts/rick-canonical-repo-runtime-discord-live-activate-smoke.ts"
      ],
      "diagnostics": [
        "merged_pr_306"
      ],
      "notes": "Discord live-activate promote; ACTIVE_VERIFIED_CURRENT path"
    },
    {
      "fingerprintId": "fp-pr-307",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 307,
      "mergeCommit": "ff9e91b7161b8d2c06512d13ba8793eabdfdf345",
      "title": "fix(runtime): A3 T14g successor-auth for LIVE_DISCORD_WINDOWS_PROMOTE_REPAIR (#307)",
      "taskIds": [
        "NS-A3-T14G-307",
        "NS-PR-307"
      ],
      "stageId": "canonical-repo-runtime-integration",
      "nightShiftBacklogIds": [
        "NS-A3-T14G-307",
        "NS-PR-307"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "runtime:a3-t14g-successor-auth-307",
      "problemSignature": "canonical_runtime:a3_t14g_live_discord_windows_promote_successor_auth",
      "affectedFiles": [
        "scripts/rick-a3-t14g-promote-successor-auth-live-openai-review.ts"
      ],
      "diagnostics": [
        "merged_pr_307"
      ],
      "notes": "A3 T14g successor auth for Discord promote repair"
    },
    {
      "fingerprintId": "fp-pr-308",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 308,
      "mergeCommit": "0928b8714d9dffe047be45f5882c325d2c4eef5e",
      "title": "docs(runtime): Stage 1 final closeout — CANONICAL_REPO_RUNTIME_INTEGRATION PASS (#308)",
      "taskIds": [
        "NS-STAGE1-CLOSEOUT-308",
        "NS-PR-308"
      ],
      "stageId": "canonical-repo-runtime-integration",
      "nightShiftBacklogIds": [
        "NS-STAGE1-CLOSEOUT-308",
        "NS-PR-308"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "runtime:stage1-final-closeout-308",
      "problemSignature": "canonical_runtime:stage1_final_closeout_pass",
      "affectedFiles": [
        "rick/reviews/canonical-repo-runtime-integration/STAGE_1_FINAL_CLOSEOUT.md"
      ],
      "diagnostics": [
        "merged_pr_308",
        "STAGE_1_STATUS=PASS"
      ],
      "notes": "Stage 1 Canonical Repo / Runtime Integration PASS / COMPLETE"
    },
    {
      "fingerprintId": "fp-pr-310",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 310,
      "mergeCommit": "392e397c48a185102172c1985fd8af39bb7a88cf",
      "title": "Night Shift no-stale-work hardening (P0–P4) (#310)",
      "taskIds": [
        "NS-NO-STALE-HARDENING",
        "NS-PR-310"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-NO-STALE-HARDENING",
        "NS-PR-310"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:no-stale-work-hardening-310",
      "problemSignature": "night_shift:no_stale_work_hardening_p0_p4",
      "affectedFiles": [
        "src/lib/rick-night-shift/mutation-unit.ts",
        "src/lib/rick-night-shift/ownership-registry.ts",
        "src/lib/rick-night-shift/morning-ledger.ts",
        "scripts/rick-night-shift-no-stale-work-acceptance-smoke.ts"
      ],
      "diagnostics": [
        "merged_pr_310",
        "openai_sup_21b773b19b620071_then_approve"
      ],
      "notes": "P0–P4 no-stale-work hardening; HOURLY_POLLING=OFF; BOG CLOSED"
    },
    {
      "fingerprintId": "fp-pr-311",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 311,
      "mergeCommit": "93661d8ec935f127314cd1c6596c24d1a5f9142f",
      "title": "docs(night-shift): PR #310 postmerge tip refresh + POSTMERGE_PASS (#311)",
      "taskIds": [
        "NS-NO-STALE-POSTMERGE-311",
        "NS-PR-311"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-NO-STALE-POSTMERGE-311",
        "NS-PR-311"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:postmerge-tip-refresh-311",
      "problemSignature": "night_shift:pr310_postmerge_tip_refresh_postmerge_pass",
      "affectedFiles": [
        "rick/reviews/night-shift/MULTI_AGENT_SYSTEM_COMPLETION_INVENTORY.json",
        "rick/reviews/night-shift/RICK_NIGHT_SHIFT_STATE.json"
      ],
      "diagnostics": [
        "merged_pr_311",
        "openai_sup_b8c1289f0aee6f7c"
      ],
      "notes": "Postmerge tip refresh after #310; POSTMERGE_PASS stamped"
    },
    {
      "fingerprintId": "fp-pr-312",
      "kind": "ORDINARY_MERGED",
      "status": "COMPLETED",
      "DURABLE_CLOSEOUT": "PASS",
      "ACTIVE_PLAN": false,
      "ELIGIBLE_FOR_REDISCOVERY": false,
      "ELIGIBLE_FOR_REEXECUTION": false,
      "pr": 312,
      "mergeCommit": "61ced4c51a9adcca7b4867d680d2b91b9f028f09",
      "title": "fix(night-shift): stop inventory tip-refresh loops after #311 (#312)",
      "taskIds": [
        "NS-P81-PRE-312",
        "NS-PR-312"
      ],
      "stageId": null,
      "nightShiftBacklogIds": [
        "NS-INVENTORY-TIP-ANCESTOR",
        "NS-PR-312"
      ],
      "remediationClass": "night_shift_ordinary",
      "rootCauseSignature": "night_shift:inventory-tip-ancestor-312",
      "problemSignature": "night_shift:inventory_tip_ancestor_or_equal_floor_pr310",
      "affectedFiles": [
        "scripts/rick-night-shift-multi-agent-inventory-smoke.ts"
      ],
      "diagnostics": [
        "merged_pr_312",
        "openai_sup_916fe17fdfb5832a",
        "POSTMERGE_REFRESH_LOOP_ELIMINATED"
      ],
      "notes": "Ancestor-or-equal TIP_MAIN + PR#310 floor; loop closed on postmerge"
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
    158,
    161,
    162,
    163,
    164,
    165,
    166,
    167,
    168,
    169,
    170,
    171,
    172,
    173,
    174,
    175,
    176,
    177,
    178,
    179,
    180,
    181,
    182,
    183,
    184,
    185,
    186,
    187,
    188,
    189,
    190,
    191,
    192,
    193,
    194,
    195,
    196,
    197,
    198,
    199,
    200,
    201,
    203,
    205,
    206,
    207,
    208,
    209,
    210,
    211,
    213,
    214,
    215,
    216,
    217,
    218,
    219,
    220,
    225,
    228,
    304,
    305,
    306,
    307,
    308,
    310,
    311,
    312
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
  "reconciliationNote": "NS-P81-001 live acceptance: fingerprint catch-up #304–#308 + #310–#312. completedPrRange=[129,312]. Stage 605 COMPLETE / TI YES / Stage1 PASS / Discord CURRENT. BOG CLOSED. Decision D NOT_AUTHORIZED. Multi-Agent NO. HOURLY_POLLING=OFF."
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
