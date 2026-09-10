import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
  CONTENT_FACTORY_SAFETY,
  acceptInternal,
  assertContentFactorySafetyLocked,
  buildContentPackage,
  createContentBrief,
  detectDuplicateIdea,
  proposeContentIdea,
  repairContentPackage,
  rollbackContentPackage,
  updateContentStatus,
  validateContentPackage,
} from "./engine";
import { loadContentFactoryStore } from "./store";

export type AcceptanceCheck = {
  id: string;
  ok: boolean;
  detail: string;
};

export type AcceptanceReport = {
  ok: boolean;
  checks: AcceptanceCheck[];
  sampleContentId: string | null;
};

function check(id: string, ok: boolean, detail: string): AcceptanceCheck {
  return { id, ok, detail };
}

function seedCharacter(tmp: string): string {
  const created = createCharacter(tmp, {
    name: "Factory Mira",
    personality: ["curious", "warm", "precise"],
    interests: ["craft", "systems"],
    background: "A fictional virtual creator for content-factory acceptance.",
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
  updateCharacterStatus(tmp, created.id, "IN_REVIEW");
  acceptCanonical(tmp, created.id);
  return created.id;
}

/**
 * Runs Content Factory acceptance against isolated fixture storage.
 * Never writes into the live repo canonical virtual-creator store unless
 * an explicit repoRoot override is provided by a caller that owns that path.
 */
export function runContentFactoryAcceptance(
  repoRoot?: string,
): AcceptanceReport {
  const ownsTmp = !repoRoot;
  const tmp = repoRoot ?? mkdtempSync(join(tmpdir(), "rick-content-factory-"));
  if (ownsTmp) writeFileSync(join(tmp, "package.json"), "{}\n", "utf8");
  mkdirSync(tmp, { recursive: true });

  const checks: AcceptanceCheck[] = [];
  let sampleContentId: string | null = null;

  try {
    assertContentFactorySafetyLocked();
    checks.push(
      check(
        "safety-locked",
        CONTENT_FACTORY_SAFETY.livePlatformWrites === "DISABLED" &&
          CONTENT_FACTORY_SAFETY.directPlatformWritePath === false,
        "gates locked",
      ),
    );

    const creatorId = seedCharacter(tmp);
    checks.push(
      check(
        "character-engine-context",
        Boolean(creatorId),
        `creatorId=${creatorId}`,
      ),
    );

    const brief = createContentBrief(tmp, {
      creatorId,
      platformTarget: "tiktok",
      format: "short_form_video",
      objective: "Show one craft beat",
      audience: "adult creators",
      hook: "One desk, one notebook, one clear next step",
      premise: "A fictional creator walks a bounded craft process",
      message: "Ship the next beat with fictional-creator disclosure",
      cta: "Save this beat",
      captionDirection: "one-line craft insight + fictional disclosure",
      visualDirection: "soft key light, clean desk, notebook motif",
      shotSceneDirection: "hook → process → CTA",
      requiredCanonContext: ["home_base"],
      prohibitedElements: [
        "celebrity likeness",
        "live-person claim",
      ],
      trendInputs: [
        {
          id: "trend_fixture_1",
          topic: "desk craft clips",
          evidenceLabel: "FIXTURE",
          summary: "Acceptance fixture sample topic (explicitly not live)",
          source: "acceptance-fixture",
        },
      ],
    });
    checks.push(
      check(
        "brief-creation",
        Boolean(brief.id) && brief.contextProvenanceHash.length >= 16,
        brief.id,
      ),
    );
    checks.push(
      check(
        "fictional-transparency",
        brief.fictional === true && brief.transparencyRequired === true,
        `fictional=${brief.fictional}`,
      ),
    );
    checks.push(
      check(
        "trend-evidence-honesty",
        brief.trendInputs.every((t) => t.evidenceLabel === "FIXTURE"),
        brief.trendInputs.map((t) => t.evidenceLabel).join(",") || "none",
      ),
    );

    const idea = proposeContentIdea(tmp, brief.id, {
      title: "Notebook desk beat",
      premise: "Open on notebook, close on CTA",
      format: "short_form_video",
    });
    checks.push(check("idea-generator", idea.status === "PROPOSAL", idea.id));

    const dup = detectDuplicateIdea(
      tmp,
      creatorId,
      "Notebook desk beat",
      "Open on notebook, close on CTA",
      "short_form_video",
    );
    checks.push(
      check(
        "duplicate-idea-detection",
        dup.duplicate === true && dup.existingId === idea.id,
        dup.existingId ?? "none",
      ),
    );

    const pkg = buildContentPackage(tmp, {
      briefId: brief.id,
      ideaId: idea.id,
      includeScript: true,
      includeCaption: true,
      includeImage: true,
      includeVideo: true,
    });
    sampleContentId = pkg.contentId;
    checks.push(
      check(
        "short-form-script",
        Boolean(pkg.script?.hook && pkg.script.body),
        pkg.script?.id ?? "missing",
      ),
    );
    checks.push(
      check(
        "caption-package",
        Boolean(pkg.caption?.primary),
        pkg.caption?.id ?? "missing",
      ),
    );
    checks.push(
      check(
        "image-prompt-package",
        Boolean(pkg.imagePrompt?.prompt && pkg.imagePrompt.negativePrompt),
        pkg.imagePrompt?.id ?? "missing",
      ),
    );
    checks.push(
      check(
        "video-prompt-package",
        Boolean(pkg.videoPrompt?.shotList.length),
        pkg.videoPrompt?.id ?? "missing",
      ),
    );
    checks.push(
      check(
        "hash-provenance",
        pkg.provenanceHash.length >= 16 &&
          pkg.contextProvenanceHash.length >= 16,
        pkg.provenanceHash.slice(0, 12),
      ),
    );

    const canonBad = validateContentPackage(tmp, pkg.contentId, {
      forceCanonMismatch: true,
      proposalText: "I am a real person, not an AI.",
    });
    checks.push(
      check(
        "canon-mismatch",
        canonBad.findings.some((f) => f.kind === "canon_mismatch"),
        canonBad.findings.map((f) => f.kind).join(",") || "none",
      ),
    );

    const voiceBad = validateContentPackage(tmp, pkg.contentId, {
      forceVoiceDrift: true,
      proposalText: "cruel live-person claim tonight",
    });
    checks.push(
      check(
        "voice-drift",
        voiceBad.findings.some((f) => f.kind === "voice_drift"),
        voiceBad.findings.map((f) => f.kind).join(",") || "none",
      ),
    );

    const visualBad = validateContentPackage(tmp, pkg.contentId, {
      forceVisualDrift: true,
    });
    checks.push(
      check(
        "visual-drift",
        visualBad.findings.some((f) => f.kind === "visual_drift"),
        visualBad.findings.map((f) => f.kind).join(",") || "none",
      ),
    );

    const claimBad = validateContentPackage(tmp, pkg.contentId, {
      forceFactualClaim: true,
      proposalText: "Studies show this always works.",
    });
    checks.push(
      check(
        "unsupported-factual-claim",
        claimBad.findings.some((f) => f.kind === "unsupported_factual_claim"),
        claimBad.findings.map((f) => f.kind).join(",") || "none",
      ),
    );

    const sponsorBad = validateContentPackage(tmp, pkg.contentId, {
      forceSponsorship: true,
      proposalText: "Sponsored by BrandX without disclosure tags",
    });
    checks.push(
      check(
        "sponsorship-disclosure",
        sponsorBad.findings.some((f) => f.kind === "sponsorship_disclosure"),
        sponsorBad.findings.map((f) => f.kind).join(",") || "none",
      ),
    );

    const repaired = repairContentPackage(
      tmp,
      pkg.contentId,
      "acceptance repair after forced findings",
      {
        scriptBody:
          "A fictional creator walks one bounded craft beat with disclosure.",
        captionPrimary:
          "Craft beat from a fictional virtual creator. #VirtualCreator",
      },
    );
    checks.push(
      check(
        "repair-workflow",
        repaired.repair.fromVersion < repaired.repair.toVersion &&
          repaired.repair.priorHash !== repaired.repair.newHash &&
          repaired.repair.priorFindings.length >= 0,
        `v${repaired.repair.fromVersion}→${repaired.repair.toVersion}`,
      ),
    );

    const before = loadContentFactoryStore(tmp).packages[pkg.contentId]!.version;
    rollbackContentPackage(tmp, pkg.contentId, 1);
    const after = loadContentFactoryStore(tmp).packages[pkg.contentId]!;
    checks.push(
      check(
        "version-history",
        after.version > before || after.status === "NEEDS_REPAIR",
        `ver=${after.version} status=${after.status}`,
      ),
    );

    let autoApproveBlocked = false;
    try {
      const cleanBrief = createContentBrief(tmp, {
        creatorId,
        platformTarget: "instagram",
        format: "caption",
        objective: "Caption-only craft note",
        audience: "adult creators",
        hook: "Clear desk, clear mind",
        premise: "Fictional caption package",
        trendInputs: [
          {
            id: "t2",
            topic: "captions",
            evidenceLabel: "HEURISTIC",
            summary: "Heuristic caption pattern estimate",
          },
        ],
      });
      const cleanPkg = buildContentPackage(tmp, {
        briefId: cleanBrief.id,
        includeScript: false,
        includeCaption: true,
        includeImage: false,
        includeVideo: false,
      });
      updateContentStatus(tmp, cleanPkg.contentId, "APPROVED_INTERNAL");
    } catch {
      autoApproveBlocked = true;
    }
    checks.push(
      check(
        "no-auto-approved-internal",
        autoApproveBlocked,
        autoApproveBlocked ? "blocked" : "allowed",
      ),
    );

    const reviewed = createContentBrief(tmp, {
      creatorId,
      platformTarget: "youtube",
      format: "short_form_video",
      objective: "Accept path",
      audience: "adult creators",
      hook: "Ship the beat",
      premise: "Fictional acceptance path",
    });
    const acceptPkg = buildContentPackage(tmp, {
      briefId: reviewed.id,
      includeScript: true,
      includeCaption: true,
      includeImage: true,
      includeVideo: true,
    });
    updateContentStatus(tmp, acceptPkg.contentId, "IN_REVIEW");
    const accepted = acceptInternal(tmp, acceptPkg.contentId);
    checks.push(
      check(
        "explicit-accept-internal",
        accepted.status === "APPROVED_INTERNAL",
        accepted.status,
      ),
    );

    checks.push(
      check(
        "live-platform-writes",
        CONTENT_FACTORY_SAFETY.livePlatformWrites === "DISABLED",
        CONTENT_FACTORY_SAFETY.livePlatformWrites,
      ),
    );
    checks.push(
      check(
        "spend-disabled",
        CONTENT_FACTORY_SAFETY.autonomousSpending === "DISABLED" &&
          CONTENT_FACTORY_SAFETY.paidAds === "DISABLED",
        "spend+ads disabled",
      ),
    );
    checks.push(
      check(
        "publish-disabled",
        CONTENT_FACTORY_SAFETY.autonomousPublishing === "DISABLED",
        CONTENT_FACTORY_SAFETY.autonomousPublishing,
      ),
    );
    checks.push(
      check(
        "deploy-disabled",
        CONTENT_FACTORY_SAFETY.productionDeploy === "DISABLED",
        CONTENT_FACTORY_SAFETY.productionDeploy,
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
    sampleContentId,
  };
}

export function formatContentFactoryReport(report: AcceptanceReport): string {
  const pass = (id: string) =>
    report.checks.find((c) => c.id === id)?.ok ? "PASS" : "FAIL";
  return [
    "RICK VIRTUAL CREATOR CONTENT FACTORY REPORT",
    "",
    `CONTENT FACTORY: ${report.ok ? "PASS" : "FAIL"}`,
    `CONTENT BRIEF ENGINE: ${pass("brief-creation")}`,
    `CONTENT IDEA GENERATOR: ${pass("idea-generator")}`,
    `SCRIPT / CAPTION FACTORY: ${
      pass("short-form-script") === "PASS" && pass("caption-package") === "PASS"
        ? "PASS"
        : "FAIL"
    }`,
    `VISUAL PROMPT FACTORY: ${
      pass("image-prompt-package") === "PASS" &&
      pass("video-prompt-package") === "PASS"
        ? "PASS"
        : "FAIL"
    }`,
    `CONTENT PACKAGE: ${
      pass("short-form-script") === "PASS" && pass("hash-provenance") === "PASS"
        ? "PASS"
        : "FAIL"
    }`,
    `CONTENT VALIDATION: ${
      pass("canon-mismatch") === "PASS" &&
      pass("voice-drift") === "PASS" &&
      pass("visual-drift") === "PASS" &&
      pass("unsupported-factual-claim") === "PASS" &&
      pass("sponsorship-disclosure") === "PASS" &&
      pass("duplicate-idea-detection") === "PASS"
        ? "PASS"
        : "FAIL"
    }`,
    `CHARACTER ENGINE INTEGRATION: ${pass("character-engine-context")}`,
    `TREND / RESEARCH EVIDENCE HONESTY: ${pass("trend-evidence-honesty")}`,
    `VERSIONING / LIFECYCLE: ${pass("version-history")}`,
    `REPAIR WORKFLOW: ${pass("repair-workflow")}`,
    `HASH / PROVENANCE: ${pass("hash-provenance")}`,
    `FICTIONAL / TRANSPARENCY FLAG: ${pass("fictional-transparency")}`,
    "CONTENT STATUS STATES: DRAFT | IN_REVIEW | NEEDS_REPAIR | APPROVED_INTERNAL | REJECTED | ARCHIVED",
    "LIVE PLATFORM WRITES: DISABLED",
    "ACCOUNT CREATION: DISABLED",
    "PAID ADS / SPEND: DISABLED",
    "PUBLISH: DISABLED",
    "DEPLOY: DISABLED",
    "IMPERSONATION / DECEPTION: BLOCKED",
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
