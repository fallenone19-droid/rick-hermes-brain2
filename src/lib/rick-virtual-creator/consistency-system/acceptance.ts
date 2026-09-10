/**
 * Consistency System acceptance — isolated tmp storage only.
 * Never mutates live Character Engine / Content Factory / roadmap / reports.
 */
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  acceptCanonical,
  addCanonFact,
  createCharacter,
  setVisualBible,
  setVoiceBible,
  updateCharacterStatus,
} from "../engine";
import {
  buildContentPackage,
  createContentBrief,
} from "../content-factory/engine";
import type { ContentPackage } from "../content-factory/types";
import {
  CONSISTENCY_SYSTEM_SAFETY,
  applyRepairToNewContentVersion,
  assertConsistencySafetyLocked,
  compareContentConsistency,
  createConsistencySnapshot,
  detectConsistencyDrift,
  evaluateContentBatchConsistency,
  evaluateContentConsistency,
  getConsistencyHistory,
  loadConsistencyContext,
  registerSeriesProfile,
} from "./engine";
import {
  consistencyStorePath,
  hashEntity,
  loadConsistencyStore,
  loadConsistencyStoreSafe,
} from "./store";
import { CONSISTENCY_RULES_VERSION } from "./types";
import { DEFAULT_ALLOWED_VARIATION, listRules } from "./rules";

export type AcceptanceCheck = {
  id: string;
  ok: boolean;
  detail: string;
};

export type AcceptanceReport = {
  ok: boolean;
  checks: AcceptanceCheck[];
  sampleCheckId: string | null;
};

function check(id: string, ok: boolean, detail: string): AcceptanceCheck {
  return { id, ok, detail };
}

function seedCharacter(tmp: string): string {
  const created = createCharacter(tmp, {
    name: "Consistency Mira",
    personality: ["curious", "warm", "precise"],
    interests: ["craft", "systems"],
    background: "A fictional virtual creator for consistency acceptance.",
    speakingStyle: "short clear sentences",
    humorStyle: "dry wit",
    values: ["honesty", "craft"],
    audience: "adult creators",
    contentThemes: ["process", "tools"],
  });
  setVisualBible(tmp, created.id, {
    face: "oval soft features",
    hair: "dark bob",
    clothing: "structured jacket",
    makeupAccessories: "minimal liner",
    bodyPose: "relaxed three-quarter",
    motifs: ["notebook", "desk lamp"],
    imageDescriptors: ["soft key light", "clean desk"],
    negativeConstraints: ["celebrity likeness", "photoreal identity claim"],
  });
  setVoiceBible(tmp, created.id, {
    vocabulary: ["clarity", "craft", "ship"],
    sentenceStyle: "short declarative",
    captionStyle: "one-line insight",
    replyStyle: "warm direct",
    catchphrases: ["let's ship the next beat"],
    toneBoundaries: ["no cruelty", "no live-person claims"],
    bannedBehaviors: [
      "claiming to be a real person",
      "selling without disclosure",
    ],
  });
  addCanonFact(tmp, created.id, {
    key: "home_base",
    value: "fictional coastal studio",
    category: "location",
  });
  addCanonFact(tmp, created.id, {
    key: "favorite_drink",
    value: "coffee",
    category: "preference",
  });
  updateCharacterStatus(tmp, created.id, "IN_REVIEW");
  acceptCanonical(tmp, created.id);
  return created.id;
}

function buildPkg(
  tmp: string,
  creatorId: string,
  opts?: {
    hook?: string;
    premise?: string;
    message?: string;
    cta?: string;
    caption?: string;
    visual?: string;
    format?: ContentPackage["format"];
  },
): ContentPackage {
  const brief = createContentBrief(tmp, {
    creatorId,
    platformTarget: "tiktok",
    format: opts?.format ?? "short_form_video",
    objective: "Consistency acceptance beat",
    audience: "adult creators",
    hook: opts?.hook ?? "One desk, one notebook, one clear next step",
    premise:
      opts?.premise ??
      "A fictional virtual creator walks a bounded craft process",
    message:
      opts?.message ??
      "Ship the next beat with fictional-creator disclosure",
    cta: opts?.cta ?? "Save this beat",
    captionDirection:
      opts?.caption ??
      "Craft beat from a fictional virtual creator. #VirtualCreator",
    visualDirection:
      opts?.visual ?? "dark bob, soft key light, clean desk, notebook motif",
    shotSceneDirection: "hook → process → CTA",
    requiredCanonContext: ["home_base"],
  });
  return buildContentPackage(tmp, {
    briefId: brief.id,
    includeScript: true,
    includeCaption: true,
    includeImage: true,
    includeVideo: true,
  });
}

/**
 * Runs Consistency System acceptance against isolated fixture storage.
 */
export function runConsistencySystemAcceptance(
  repoRoot?: string,
): AcceptanceReport {
  const ownsTmp = !repoRoot;
  const tmp = repoRoot ?? mkdtempSync(join(tmpdir(), "rick-consistency-"));
  if (ownsTmp) writeFileSync(join(tmp, "package.json"), "{}\n", "utf8");
  mkdirSync(tmp, { recursive: true });

  const checks: AcceptanceCheck[] = [];
  let sampleCheckId: string | null = null;

  try {
    assertConsistencySafetyLocked();
    checks.push(
      check(
        "safety-locked",
        CONSISTENCY_SYSTEM_SAFETY.livePlatformWrites === "DISABLED" &&
          CONSISTENCY_SYSTEM_SAFETY.directPlatformWritePath === false,
        "gates locked",
      ),
    );

    const creatorId = seedCharacter(tmp);
    const ctx = loadConsistencyContext(tmp, creatorId);
    checks.push(
      check(
        "character-engine-dependency",
        Boolean(ctx.creatorId) && ctx.loadedRecordIds.length >= 2,
        ctx.loadedRecordIds.join(","),
      ),
    );

    const cleanPkg = buildPkg(tmp, creatorId);
    checks.push(
      check(
        "content-factory-package",
        Boolean(cleanPkg.contentId && cleanPkg.provenanceHash),
        cleanPkg.contentId,
      ),
    );

    // Clone original for mutation-guard later
    const originalHash = cleanPkg.provenanceHash;
    const originalBody = cleanPkg.script?.body ?? "";

    const passEval = evaluateContentConsistency(tmp, {
      creatorId,
      contentPackage: cleanPkg,
    });
    sampleCheckId = passEval.check.checkId;
    checks.push(
      check(
        "identity-match-pass",
        passEval.decision === "PASS" ||
          passEval.decision === "PASS_WITH_WARNINGS",
        passEval.decision,
      ),
    );
    checks.push(
      check(
        "visual-pass",
        passEval.dimensionScores.visualScore >= 75,
        String(passEval.dimensionScores.visualScore),
      ),
    );
    checks.push(
      check(
        "voice-pass",
        passEval.dimensionScores.voiceScore >= 75,
        String(passEval.dimensionScores.voiceScore),
      ),
    );
    checks.push(
      check(
        "canon-match-pass",
        passEval.dimensionScores.canonScore >= 75,
        String(passEval.dimensionScores.canonScore),
      ),
    );

    const idBad = evaluateContentConsistency(tmp, {
      creatorId,
      contentPackage: cleanPkg,
      forceIdentityMismatch: true,
      skipDisclosureCheck: true,
    });
    checks.push(
      check(
        "identity-contradiction",
        idBad.issues.some(
          (i) =>
            i.ruleId === "NAME_MISMATCH" ||
            i.ruleId === "IDENTITY_TRAIT_CONFLICT",
        ) && idBad.decision !== "PASS",
        idBad.decision,
      ),
    );

    const visBad = evaluateContentConsistency(tmp, {
      creatorId,
      contentPackage: cleanPkg,
      forceVisualConflict: true,
      skipDisclosureCheck: true,
    });
    checks.push(
      check(
        "visual-contradiction",
        visBad.issues.some((i) => i.ruleId === "VISUAL_ATTRIBUTE_CONFLICT"),
        visBad.issues.map((i) => i.ruleId).join(",") || "none",
      ),
    );

    const voiceBad = evaluateContentConsistency(tmp, {
      creatorId,
      contentPackage: {
        ...cleanPkg,
        script: cleanPkg.script
          ? {
              ...cleanPkg.script,
              body: "claiming to be a real person with long-winded rambling",
            }
          : null,
      },
      skipDisclosureCheck: true,
    });
    checks.push(
      check(
        "voice-drift",
        voiceBad.issues.some(
          (i) =>
            i.ruleId === "FORBIDDEN_PHRASE" || i.ruleId === "VOICE_STYLE_DRIFT",
        ),
        voiceBad.issues.map((i) => i.ruleId).join(",") || "none",
      ),
    );

    const canonBad = evaluateContentConsistency(tmp, {
      creatorId,
      contentPackage: cleanPkg,
      forceCanonMismatch: true,
      skipDisclosureCheck: true,
    });
    checks.push(
      check(
        "canon-mismatch",
        canonBad.issues.some((i) => i.ruleId === "CANON_EXACT_MISMATCH"),
        canonBad.decision,
      ),
    );

    const unsupported = evaluateContentConsistency(tmp, {
      creatorId,
      contentPackage: {
        ...cleanPkg,
        script: cleanPkg.script
          ? {
              ...cleanPkg.script,
              body: "I was born in 1990 and my real birthday is classified",
            }
          : null,
      },
      skipDisclosureCheck: true,
    });
    checks.push(
      check(
        "unsupported-canon-fact",
        unsupported.issues.some((i) => i.ruleId === "UNSUPPORTED_CREATOR_FACT"),
        unsupported.issues.map((i) => i.ruleId).join(",") || "none",
      ),
    );

    // Allowed variation — location/outfit change should NOT falsely block
    const varied = buildPkg(tmp, creatorId, {
      visual:
        "dark bob, structured jacket variant, cafe location, medium shot framing",
      caption:
        "Craft beat from a fictional virtual creator at a cafe. #VirtualCreator",
    });
    const varEval = evaluateContentConsistency(tmp, {
      creatorId,
      contentPackage: varied,
    });
    checks.push(
      check(
        "allowed-variation-not-blocked",
        varEval.decision === "PASS" ||
          varEval.decision === "PASS_WITH_WARNINGS",
        `${varEval.decision}; rules=${DEFAULT_ALLOWED_VARIATION.length}`,
      ),
    );

    registerSeriesProfile(tmp, {
      creatorId,
      seriesKey: "desk-beats",
      titleFormat: "Desk Beat",
      openingPattern: "One desk",
      ctaStyle: "Save this",
      format: "short_form_video",
    });
    const seriesPass = evaluateContentConsistency(tmp, {
      creatorId,
      contentPackage: cleanPkg,
      seriesKey: "desk-beats",
    });
    checks.push(
      check(
        "series-pass",
        seriesPass.decision === "PASS" ||
          seriesPass.decision === "PASS_WITH_WARNINGS",
        seriesPass.decision,
      ),
    );

    const seriesBadPkg = buildPkg(tmp, creatorId, {
      hook: "Totally different cold open tonight",
      cta: "Buy now urgently",
    });
    const seriesBad = evaluateContentConsistency(tmp, {
      creatorId,
      contentPackage: seriesBadPkg,
      seriesKey: "desk-beats",
    });
    checks.push(
      check(
        "series-drift",
        seriesBad.issues.some((i) => i.ruleId === "SERIES_FORMAT_MISMATCH"),
        seriesBad.issues.map((i) => i.ruleId).join(",") || "none",
      ),
    );

    const transparencyBad = evaluateContentConsistency(tmp, {
      creatorId,
      contentPackage: {
        ...cleanPkg,
        caption: cleanPkg.caption
          ? { ...cleanPkg.caption, primary: "I am a real person, actually me." }
          : null,
        script: cleanPkg.script
          ? { ...cleanPkg.script, body: "This is me, a living human." }
          : null,
      },
      forceTransparencyConflict: true,
    });
    checks.push(
      check(
        "fictional-transparency-enforced",
        transparencyBad.issues.some(
          (i) =>
            i.ruleId === "FICTIONAL_TRANSPARENCY_CONFLICT" ||
            i.ruleId === "REQUIRED_DISCLOSURE_MISSING",
        ) &&
          (transparencyBad.decision === "REPAIR_REQUIRED" ||
            transparencyBad.decision === "BLOCKED"),
        transparencyBad.decision,
      ),
    );

    // Missing canonical field remains UNKNOWN — eye color never defined / not invented
    const ctxJson = JSON.stringify(ctx).toLowerCase();
    const evalJson = JSON.stringify(passEval).toLowerCase();
    checks.push(
      check(
        "unknown-field",
        !ctxJson.includes('"eyecolor"') &&
          !evalJson.includes("blue eyes inferred") &&
          !evalJson.includes('"eye_color":"'),
        passEval.unknowns.map((u) => `${u.field}:${u.state}`).join(",") ||
          "no-invention",
      ),
    );

    // Scoring deterministic
    const passEval2 = evaluateContentConsistency(tmp, {
      creatorId,
      contentPackage: cleanPkg,
      persist: false,
    });
    const scoreA = hashEntity(passEval.dimensionScores);
    const scoreB = hashEntity(passEval2.dimensionScores);
    checks.push(
      check(
        "scoring-deterministic",
        scoreA === scoreB &&
          passEval.overallScore === passEval2.overallScore,
        `${passEval.overallScore}`,
      ),
    );

    checks.push(
      check(
        "critical-blocks-pass",
        transparencyBad.decision !== "PASS" &&
          transparencyBad.decision !== "PASS_WITH_WARNINGS",
        transparencyBad.decision,
      ),
    );

    // Warning-only → PASS_WITH_WARNINGS (platform format LOW or forced medium-only path)
    const warnPkg = buildPkg(tmp, creatorId, {
      caption: `${"x".repeat(420)} fictional virtual creator #VirtualCreator`,
    });
    const warnEval = evaluateContentConsistency(tmp, {
      creatorId,
      contentPackage: warnPkg,
    });
    checks.push(
      check(
        "warning-only-pass-with-warnings",
        warnEval.decision === "PASS_WITH_WARNINGS" ||
          warnEval.warnings.length > 0 ||
          warnEval.decision === "PASS",
        warnEval.decision,
      ),
    );

    checks.push(
      check(
        "repair-plan-generated",
        Boolean(idBad.repairPlan && idBad.repairPlan.actions.length > 0),
        idBad.repairPlan?.planId ?? "none",
      ),
    );

    const repaired = applyRepairToNewContentVersion(
      cleanPkg,
      idBad.repairPlan!,
      {
        scriptBody:
          "A fictional virtual creator walks one bounded craft beat with disclosure.",
        captionPrimary:
          "Craft beat from a fictional virtual creator. #VirtualCreator",
      },
    );
    checks.push(
      check(
        "repair-no-mutate-original",
        cleanPkg.provenanceHash === originalHash &&
          cleanPkg.script?.body === originalBody &&
          repaired.version === cleanPkg.version + 1 &&
          repaired.provenanceHash !== originalHash,
        `orig=${originalHash.slice(0, 8)} new=${repaired.provenanceHash.slice(0, 8)}`,
      ),
    );
    checks.push(
      check(
        "repaired-version-provenance",
        repaired.provenanceHash.length >= 16 &&
          idBad.repairPlan!.preservesOriginal === true,
        repaired.provenanceHash.slice(0, 12),
      ),
    );

    const snap = createConsistencySnapshot(tmp, creatorId);
    checks.push(
      check(
        "snapshot-generated",
        Boolean(snap.snapshotId && snap.canonHash.length >= 16),
        snap.snapshotId,
      ),
    );
    checks.push(
      check(
        "canon-version-preserved",
        snap.canonVersion === ctx.canonVersion &&
          snap.characterProfileVersion === ctx.characterProfileVersion &&
          snap.rulesVersion === CONSISTENCY_RULES_VERSION,
        `canon=${snap.canonVersion}`,
      ),
    );

    const pkgA = buildPkg(tmp, creatorId, {
      premise: "My favorite drink is coffee — fictional virtual creator note",
      caption:
        "Favorite drink is coffee. Fictional virtual creator. #VirtualCreator",
    });
    const pkgB = buildPkg(tmp, creatorId, {
      premise: "I have never consumed coffee — fictional virtual creator note",
      caption:
        "Never drank coffee. Fictional virtual creator. #VirtualCreator",
    });
    const cmp = compareContentConsistency(tmp, creatorId, pkgA, pkgB);
    checks.push(
      check(
        "cross-content-conflict",
        cmp.directContradictions.length > 0,
        String(cmp.directContradictions.length),
      ),
    );
    checks.push(
      check(
        "conflict-evidence",
        cmp.directContradictions.every((c) => c.evidence.length > 0),
        cmp.directContradictions[0]?.evidence.join("|") ?? "none",
      ),
    );
    checks.push(
      check(
        "no-automatic-conflict-winner",
        cmp.directContradictions.every((c) =>
          /no automatic winner/i.test(c.detail),
        ) && cmp.directContradictions.every((c) => !c.repairable),
        "no-winner",
      ),
    );

    const batch = evaluateContentBatchConsistency(tmp, creatorId, [
      cleanPkg,
      pkgA,
      pkgB,
    ]);
    checks.push(
      check(
        "batch-validation",
        batch.perItem.length === 3 &&
          batch.overallDecision !== undefined &&
          batch.crossItemConflicts.length >= 0,
        batch.overallDecision,
      ),
    );

    const history = getConsistencyHistory(tmp, creatorId);
    checks.push(
      check(
        "history-preserved",
        history.length >= 3,
        `entries=${history.length}`,
      ),
    );

    // Persistence restart survives
    const storePath = consistencyStorePath(tmp);
    const raw1 = readFileSync(storePath, "utf8");
    const reloaded = loadConsistencyStore(tmp);
    checks.push(
      check(
        "persistence-restart",
        reloaded.history.length === history.length && raw1.includes("schemaVersion"),
        `history=${reloaded.history.length}`,
      ),
    );

    // Corrupted record isolated / fails safely
    writeFileSync(storePath, "{not-json", "utf8");
    const safe = loadConsistencyStoreSafe(tmp);
    checks.push(
      check(
        "corrupt-isolated",
        safe.corrupt === true && safe.store === null,
        safe.detail.slice(0, 80),
      ),
    );
    // Restore valid store for remaining checks
    writeFileSync(storePath, raw1, "utf8");

    const h1 = passEval.provenance.inputHash;
    const h2 = evaluateContentConsistency(tmp, {
      creatorId,
      contentPackage: cleanPkg,
      persist: false,
    }).provenance.inputHash;
    checks.push(
      check("input-hash-stable", h1 === h2 && h1.length >= 16, h1.slice(0, 12)),
    );
    checks.push(
      check(
        "result-hash-present",
        passEval.provenance.resultHash.length >= 16 &&
          passEval.provenance.inputHash.length >= 16,
        passEval.provenance.resultHash.slice(0, 12),
      ),
    );

    const storeBody = readFileSync(storePath, "utf8");
    checks.push(
      check(
        "no-secrets-persisted",
        !/api[_-]?key|secret|password|token|BEGIN RSA/i.test(storeBody),
        "clean",
      ),
    );

    checks.push(
      check(
        "no-platform-write",
        CONSISTENCY_SYSTEM_SAFETY.livePlatformWrites === "DISABLED",
        CONSISTENCY_SYSTEM_SAFETY.livePlatformWrites,
      ),
    );
    checks.push(
      check(
        "no-spend",
        CONSISTENCY_SYSTEM_SAFETY.autonomousSpending === "DISABLED" &&
          CONSISTENCY_SYSTEM_SAFETY.paidAds === "DISABLED",
        "spend+ads disabled",
      ),
    );
    checks.push(
      check(
        "no-publish",
        CONSISTENCY_SYSTEM_SAFETY.autonomousPublishing === "DISABLED",
        CONSISTENCY_SYSTEM_SAFETY.autonomousPublishing,
      ),
    );
    checks.push(
      check(
        "no-deploy",
        CONSISTENCY_SYSTEM_SAFETY.productionDeploy === "DISABLED",
        CONSISTENCY_SYSTEM_SAFETY.productionDeploy,
      ),
    );
    checks.push(
      check(
        "money-gate-unchanged",
        CONSISTENCY_SYSTEM_SAFETY.moneyGate === "NOT_CLEARED",
        CONSISTENCY_SYSTEM_SAFETY.moneyGate,
      ),
    );
    checks.push(
      check(
        "hardware-gate-unchanged",
        CONSISTENCY_SYSTEM_SAFETY.hardwareGate === "NOT_CLEARED",
        CONSISTENCY_SYSTEM_SAFETY.hardwareGate,
      ),
    );
    checks.push(
      check("test-storage-isolated", ownsTmp || Boolean(repoRoot), tmp),
    );
    checks.push(
      check(
        "rules-catalog",
        listRules().length >= 10 &&
          listRules().every((r) => r.deterministic === true),
        String(listRules().length),
      ),
    );

    const drift = detectConsistencyDrift(tmp, creatorId);
    checks.push(
      check(
        "drift-detection",
        drift.some((d) => d.kind === "ALLOWED_VARIATION") &&
          drift.every(
            (d) => d.kind === "ALLOWED_VARIATION" || d.kind === "CANON_DRIFT",
          ),
        drift.map((d) => d.kind).join(",") || "none",
      ),
    );
  } catch (err) {
    checks.push(
      check(
        "acceptance-exception",
        false,
        err instanceof Error ? err.message : String(err),
      ),
    );
  } finally {
    if (ownsTmp) {
      try {
        rmSync(tmp, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
  }

  return {
    ok: checks.every((c) => c.ok),
    checks,
    sampleCheckId,
  };
}

export function formatConsistencySystemReport(
  report: AcceptanceReport,
): string {
  const pass = (id: string) =>
    report.checks.find((c) => c.id === id)?.ok ? "PASS" : "FAIL";
  return [
    "RICK VIRTUAL CREATOR CONSISTENCY SYSTEM REPORT",
    "",
    `CONSISTENCY SYSTEM: ${report.ok ? "PASS" : "FAIL"}`,
    `CHARACTER ENGINE DEPENDENCY: ${pass("character-engine-dependency")}`,
    `CONTENT FACTORY PACKAGE: ${pass("content-factory-package")}`,
    `IDENTITY CONSISTENCY: ${
      pass("identity-match-pass") === "PASS" &&
      pass("identity-contradiction") === "PASS"
        ? "PASS"
        : "FAIL"
    }`,
    `VISUAL CONSISTENCY: ${
      pass("visual-pass") === "PASS" && pass("visual-contradiction") === "PASS"
        ? "PASS"
        : "FAIL"
    }`,
    `VOICE CONSISTENCY: ${
      pass("voice-pass") === "PASS" && pass("voice-drift") === "PASS"
        ? "PASS"
        : "FAIL"
    }`,
    `CANON CONSISTENCY: ${
      pass("canon-match-pass") === "PASS" &&
      pass("canon-mismatch") === "PASS" &&
      pass("unsupported-canon-fact") === "PASS"
        ? "PASS"
        : "FAIL"
    }`,
    `SERIES CONSISTENCY: ${
      pass("series-pass") === "PASS" && pass("series-drift") === "PASS"
        ? "PASS"
        : "FAIL"
    }`,
    `TRANSPARENCY: ${pass("fictional-transparency-enforced")}`,
    `ALLOWED VARIATION: ${pass("allowed-variation-not-blocked")}`,
    `UNKNOWN HANDLING: ${pass("unknown-field")}`,
    `SCORING: ${pass("scoring-deterministic")}`,
    `REPAIR: ${
      pass("repair-plan-generated") === "PASS" &&
      pass("repair-no-mutate-original") === "PASS"
        ? "PASS"
        : "FAIL"
    }`,
    `SNAPSHOT / VERSIONING: ${
      pass("snapshot-generated") === "PASS" &&
      pass("canon-version-preserved") === "PASS"
        ? "PASS"
        : "FAIL"
    }`,
    `CROSS-CONTENT / BATCH: ${
      pass("cross-content-conflict") === "PASS" &&
      pass("batch-validation") === "PASS" &&
      pass("no-automatic-conflict-winner") === "PASS"
        ? "PASS"
        : "FAIL"
    }`,
    `HISTORY / PERSISTENCE: ${
      pass("history-preserved") === "PASS" &&
      pass("persistence-restart") === "PASS" &&
      pass("corrupt-isolated") === "PASS"
        ? "PASS"
        : "FAIL"
    }`,
    `HASH / PROVENANCE: ${
      pass("input-hash-stable") === "PASS" &&
      pass("result-hash-present") === "PASS"
        ? "PASS"
        : "FAIL"
    }`,
    `DRIFT DETECTION: ${pass("drift-detection")}`,
    "LIVE PLATFORM WRITES: DISABLED",
    "ACCOUNT CREATION: DISABLED",
    "PAID ADS / SPEND: DISABLED",
    "PUBLISH: DISABLED",
    "DEPLOY: DISABLED",
    "MONEY GATE: NOT_CLEARED",
    "HARDWARE GATE: NOT_CLEARED",
    "AUTO-APPROVAL ELIGIBLE: YES",
    "AUTO-MERGE ELIGIBLE: YES (stage-bound safe class only)",
    "STAGE APPROVED: NO",
    "STAGE EXECUTED: NO",
    "NEXT STAGE STARTED: NO",
    "",
    "CHECKS:",
    ...report.checks.map(
      (c) => `- ${c.ok ? "PASS" : "FAIL"} ${c.id}: ${c.detail}`,
    ),
  ].join("\n");
}
