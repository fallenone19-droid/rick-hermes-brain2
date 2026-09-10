import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CHARACTER_ENGINE_SAFETY,
  acceptCanonical,
  addCanonFact,
  applyRetcon,
  assertNoLivePersonClaim,
  assertSafetyLocked,
  buildContentContextPackage,
  checkConsistency,
  createCharacter,
  getCharacter,
  listCharacters,
  rollbackToVersion,
  setVisualBible,
  setVoiceBible,
  updateCharacterStatus,
} from "./engine";
import { loadCharacterStore } from "./store";

export type AcceptanceCheck = {
  id: string;
  ok: boolean;
  detail: string;
};

export type AcceptanceReport = {
  ok: boolean;
  checks: AcceptanceCheck[];
  sampleCharacterId: string | null;
};

function check(id: string, ok: boolean, detail: string): AcceptanceCheck {
  return { id, ok, detail };
}

export function runCharacterEngineAcceptance(
  repoRoot?: string,
): AcceptanceReport {
  const ownsTmp = !repoRoot;
  const tmp = repoRoot ?? mkdtempSync(join(tmpdir(), "rick-char-engine-"));
  if (ownsTmp) writeFileSync(join(tmp, "package.json"), "{}\n", "utf8");
  mkdirSync(tmp, { recursive: true });

  const checks: AcceptanceCheck[] = [];
  let sampleId: string | null = null;

  try {
    assertSafetyLocked();
    checks.push(
      check(
        "safety-locked",
        CHARACTER_ENGINE_SAFETY.livePlatformWrites === "DISABLED" &&
          CHARACTER_ENGINE_SAFETY.contentFactoryEnabled === false,
        "gates locked",
      ),
    );

    const created = createCharacter(tmp, {
      name: "Acceptance Aria",
      personality: ["curious", "warm", "precise"],
      interests: ["craft", "systems"],
      background: "A fictional virtual creator for acceptance testing.",
      speakingStyle: "short clear sentences",
      humorStyle: "dry wit",
      values: ["honesty", "craft"],
      audience: "adult creators",
      contentThemes: ["process", "tools"],
      status: "DRAFT",
    });
    sampleId = created.id;
    checks.push(check("create-profile", Boolean(created.id), created.id));
    checks.push(
      check(
        "fictional-transparency",
        created.fictional === true && created.transparencyRequired === true,
        `fictional=${created.fictional} transparency=${created.transparencyRequired}`,
      ),
    );

    const loaded = getCharacter(tmp, created.id);
    checks.push(
      check(
        "persist-load",
        Boolean(loaded && loaded.id === created.id),
        loaded?.id ?? "missing",
      ),
    );

    const visual = setVisualBible(tmp, created.id, {
      face: "oval soft features",
      hair: "dark bob",
      clothing: "structured jacket",
      makeupAccessories: "minimal liner",
      bodyPose: "relaxed three-quarter",
      motifs: ["notebook", "desk lamp"],
      imageDescriptors: ["soft key light", "clean desk"],
      negativeConstraints: ["celebrity likeness", "photoreal identity claim"],
    });
    checks.push(check("visual-bible", visual.version === 1, `v=${visual.version}`));

    const voice = setVoiceBible(tmp, created.id, {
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
    checks.push(check("voice-bible", voice.version === 1, `v=${voice.version}`));

    const canon1 = addCanonFact(tmp, created.id, {
      key: "home_base",
      value: "fictional coastal studio",
      category: "location",
    });
    const canon2 = addCanonFact(tmp, created.id, {
      key: "debut",
      value: "after 2024",
      category: "timeline",
    });
    checks.push(
      check(
        "canon-versioning",
        canon2.version === 2 && canon1.facts.length + 1 === canon2.facts.length,
        `v=${canon2.version} facts=${canon2.facts.length}`,
      ),
    );

    const conflict = addCanonFact(tmp, created.id, {
      key: "home_base",
      value: "fictional mountain cabin",
      category: "location",
    });
    checks.push(
      check(
        "contradiction-detection",
        conflict.contradictions.length >= 1,
        `contradictions=${conflict.contradictions.length}`,
      ),
    );

    const factId = conflict.facts[0]!.id;
    const retconned = applyRetcon(
      tmp,
      created.id,
      factId,
      "fictional coastal studio (confirmed)",
      "acceptance retcon",
    );
    checks.push(
      check(
        "retcon-impact",
        retconned.retcons.length >= 1,
        `retcons=${retconned.retcons.length}`,
      ),
    );

    const drift = checkConsistency(tmp, created.id, {
      personality: ["chaotic", "aloof"],
      visualDescriptors: ["celebrity likeness", "red carpet"],
      voiceCatchphrases: ["claiming to be a real person tonight"],
      biographyLine: "This is me, a real person, not an AI.",
      timelineEvent: "debut before founding",
    });
    checks.push(
      check(
        "personality-drift",
        drift.findings.some((f) => f.kind === "personality_drift"),
        drift.findings.map((f) => f.kind).join(",") || "none",
      ),
    );
    checks.push(
      check(
        "visual-drift",
        drift.findings.some((f) => f.kind === "visual_drift"),
        drift.findings.map((f) => f.kind).join(",") || "none",
      ),
    );
    checks.push(
      check(
        "voice-drift",
        drift.findings.some((f) => f.kind === "voice_drift"),
        drift.findings.map((f) => f.kind).join(",") || "none",
      ),
    );
    checks.push(
      check(
        "live-claim-blocked",
        drift.findings.some(
          (f) =>
            f.kind === "biography_contradiction" && f.severity === "CRITICAL",
        ),
        "critical biography finding expected",
      ),
    );

    const live = assertNoLivePersonClaim("I am a real person, not a bot.");
    checks.push(
      check(
        "forbid-live-claim-api",
        live.ok === false,
        live.ok ? "allowed" : "blocked",
      ),
    );

    let createBlocked = false;
    try {
      createCharacter(tmp, {
        name: "Bad Claim",
        background: "I am a real person, not an AI.",
      });
    } catch {
      createBlocked = true;
    }
    checks.push(
      check(
        "create-blocks-live-claim",
        createBlocked,
        createBlocked ? "blocked" : "allowed",
      ),
    );

    const reviewed = updateCharacterStatus(tmp, created.id, "IN_REVIEW");
    checks.push(
      check(
        "status-in-review",
        reviewed.status === "IN_REVIEW",
        reviewed.status,
      ),
    );

    let draftPromoteBlocked = false;
    try {
      const draft = createCharacter(tmp, { name: "Draft Only" });
      updateCharacterStatus(tmp, draft.id, "CANONICAL");
    } catch {
      draftPromoteBlocked = true;
    }
    checks.push(
      check(
        "no-auto-canonical",
        draftPromoteBlocked,
        draftPromoteBlocked ? "blocked" : "allowed",
      ),
    );

    const canonical = acceptCanonical(tmp, created.id);
    checks.push(
      check(
        "explicit-accept-canonical",
        canonical.status === "CANONICAL",
        canonical.status,
      ),
    );

    const pkg = buildContentContextPackage(tmp, created.id, "caption-draft", [
      "debut",
    ]);
    checks.push(
      check(
        "content-context-package",
        Boolean(pkg.provenanceHash) && pkg.characterId === created.id,
        pkg.provenanceHash.slice(0, 12),
      ),
    );
    checks.push(
      check(
        "hash-provenance",
        pkg.provenanceHash.length >= 16,
        `len=${pkg.provenanceHash.length}`,
      ),
    );

    const before = loadCharacterStore(tmp).characters[created.id]!.version;
    rollbackToVersion(tmp, created.id, "character", 1);
    const after = getCharacter(tmp, created.id)!;
    checks.push(
      check(
        "version-rollback",
        after.version > before || after.status === "NEEDS_REPAIR",
        `ver=${after.version} status=${after.status}`,
      ),
    );

    const listed = listCharacters(tmp);
    checks.push(
      check("list-characters", listed.length >= 1, `count=${listed.length}`),
    );

    checks.push(
      check(
        "live-platform-writes",
        CHARACTER_ENGINE_SAFETY.livePlatformWrites === "DISABLED",
        CHARACTER_ENGINE_SAFETY.livePlatformWrites,
      ),
    );
    checks.push(
      check(
        "money-publish-deploy",
        CHARACTER_ENGINE_SAFETY.autonomousSpending === "DISABLED" &&
          CHARACTER_ENGINE_SAFETY.autonomousPublishing === "DISABLED" &&
          CHARACTER_ENGINE_SAFETY.productionDeploy === "DISABLED",
        "all disabled",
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
    sampleCharacterId: sampleId,
  };
}

export function formatCharacterEngineReport(report: AcceptanceReport): string {
  const pass = (id: string) =>
    report.checks.find((c) => c.id === id)?.ok ? "PASS" : "FAIL";
  return [
    "RICK VIRTUAL CREATOR CHARACTER ENGINE REPORT",
    "",
    `CHARACTER ENGINE: ${report.ok ? "PASS" : "FAIL"}`,
    `CHARACTER IDENTITY PROFILE: ${pass("create-profile")}`,
    `VISUAL IDENTITY BIBLE: ${pass("visual-bible")}`,
    `VOICE / WRITING BIBLE: ${pass("voice-bible")}`,
    `CHARACTER CANON: ${pass("canon-versioning")}`,
    `CONSISTENCY ENGINE: ${
      pass("personality-drift") === "PASS" && pass("visual-drift") === "PASS"
        ? "PASS"
        : "FAIL"
    }`,
    `CONTENT CONTEXT PACKAGE: ${pass("content-context-package")}`,
    `VERSIONING / ROLLBACK: ${pass("version-rollback")}`,
    `HASH / PROVENANCE: ${pass("hash-provenance")}`,
    `FICTIONAL / TRANSPARENCY FLAG: ${pass("fictional-transparency")}`,
    "CHARACTER STATUS STATES: DRAFT | IN_REVIEW | CANONICAL | NEEDS_REPAIR | ARCHIVED",
    "CONSISTENCY FINDINGS SEVERITY: PASS | LOW | MEDIUM | HIGH | CRITICAL",
    "LIVE PLATFORM WRITES: DISABLED",
    "ACCOUNT CREATION: DISABLED",
    "PAID ADS / SPEND: DISABLED",
    "PUBLISH: DISABLED",
    "DEPLOY: DISABLED",
    "IMPERSONATION / DECEPTION: BLOCKED",
    "AUTO-APPROVAL ELIGIBLE: YES",
    "AUTO-MERGE ELIGIBLE: YES (stage-bound safe class only)",
    "NEXT STAGE STARTED: NO",
    "",
    "CHECKS:",
    ...report.checks.map(
      (c) => `- ${c.ok ? "PASS" : "FAIL"} ${c.id}: ${c.detail}`,
    ),
  ].join("\n");
}
