/**
 * Independent draft verification — never mutates canon.
 */
import { runAllContinuityChecks } from "./continuity-checks";
import { getBible } from "./continuity-persistence";
import { assertVerifiedDoesNotMutateCanon } from "./drafting-gates";
import { getSceneDraft, saveSceneDraft } from "./drafting-persistence";
import { newBookId, nowIso } from "./ids";
import type {
  DraftIssue,
  DraftIssueCode,
  SceneDraft,
} from "./stage4-contracts";

const MARKERS: Array<{
  re: RegExp;
  code: DraftIssueCode;
  severity: DraftIssue["severity"];
  title: string;
}> = [
  { re: /\[\[LEAK:/i, code: "KNOWLEDGE_LEAK", severity: "HIGH", title: "Knowledge leak" },
  { re: /\[\[POV:/i, code: "POV_VIOLATION", severity: "HIGH", title: "POV violation" },
  { re: /\[\[DEAD:/i, code: "DEAD_CHARACTER_APPEARANCE", severity: "CRITICAL", title: "Dead character appearance" },
  { re: /\[\[TIMELINE:/i, code: "TIMELINE_CONFLICT", severity: "HIGH", title: "Timeline conflict" },
  { re: /\[\[WORLD:/i, code: "WORLD_RULE_VIOLATION", severity: "HIGH", title: "World-rule violation" },
  { re: /\[\[TERM:/i, code: "TERMINOLOGY_DRIFT", severity: "MEDIUM", title: "Terminology drift" },
  { re: /\[\[STYLE:/i, code: "STYLE_DRIFT", severity: "MEDIUM", title: "Style drift" },
  { re: /\[\[VOICE:/i, code: "CHARACTER_VOICE_DRIFT", severity: "MEDIUM", title: "Character voice drift" },
  { re: /\[\[RESEARCH:/i, code: "RESEARCH_CONTRADICTION", severity: "HIGH", title: "Research contradiction" },
  { re: /\[\[HIGHSTAKES:/i, code: "HIGH_STAKES_UNVERIFIED", severity: "HIGH", title: "High-stakes unverified" },
  { re: /\[\[REPEAT_EXPO\]\]/i, code: "REPEATED_EXPOSITION", severity: "LOW", title: "Repeated exposition" },
  { re: /\[\[REPEAT_DESC\]\]/i, code: "REPEATED_DESCRIPTION", severity: "LOW", title: "Repeated description" },
  { re: /\[\[REPEAT_EMO\]\]/i, code: "REPEATED_EMOTIONAL_BEAT", severity: "LOW", title: "Repeated emotional beat" },
  { re: /\[\[REPEAT_DIALOGUE\]\]/i, code: "REPETITIVE_DIALOGUE", severity: "LOW", title: "Repetitive dialogue" },
  { re: /\[\[FILLER\]\]/i, code: "FILLER", severity: "LOW", title: "Filler" },
  { re: /\[\[ABRUPT\]\]/i, code: "ABRUPT_PACING", severity: "MEDIUM", title: "Abrupt pacing" },
  { re: /\[\[NO_OBJECTIVE\]\]/i, code: "SCENE_OBJECTIVE_FAILURE", severity: "HIGH", title: "Scene objective failure" },
  { re: /\[\[DROPPED_THREAD\]\]/i, code: "DROPPED_THREAD", severity: "HIGH", title: "Dropped thread" },
  { re: /\[\[MISSED_PAYOFF\]\]/i, code: "MISSED_PAYOFF", severity: "HIGH", title: "Missed payoff" },
  { re: /\[\[CLUE_UNFAIR\]\]/i, code: "CLUE_FAIRNESS_FAIL", severity: "HIGH", title: "Clue fairness fail" },
  { re: /\[\[CHAR_FACT:/i, code: "CHARACTER_FACT_CONFLICT", severity: "HIGH", title: "Character fact conflict" },
];

function detect(prose: string): DraftIssue[] {
  const issues: DraftIssue[] = [];
  for (const m of MARKERS) {
    if (m.re.test(prose)) {
      const blocking = m.severity === "HIGH" || m.severity === "CRITICAL";
      issues.push({
        id: newBookId("dissue"),
        code: m.code,
        severity: m.severity,
        status: "OPEN",
        title: m.title,
        explanation: `Detected in draft prose via marker ${m.re}`,
        proposedFix: "Repair draft to remove contradiction / drift",
        blocking,
      });
    }
  }
  return issues;
}

export async function verifySceneDraft(opts: {
  sceneDraftId: string;
  verifierWorkerId?: string;
}): Promise<{ ok: boolean; text: string; sceneDraft?: SceneDraft }> {
  assertVerifiedDoesNotMutateCanon();
  const verifierWorkerId = opts.verifierWorkerId || "worker_verification_1";
  const scene = await getSceneDraft(opts.sceneDraftId);
  if (!scene) return { ok: false, text: `SceneDraft ${opts.sceneDraftId} not found` };

  if (scene.lifecycle === "ACCEPTED_CANON" || scene.lifecycle === "REJECTED") {
    return {
      ok: true,
      text: `Idempotent: already ${scene.lifecycle}`,
      sceneDraft: scene,
    };
  }

  if (verifierWorkerId === scene.writerWorkerId) {
    const next: SceneDraft = {
      ...scene,
      lifecycle: "REPAIR_REQUIRED",
      issues: [
        {
          id: newBookId("dissue"),
          code: "SELF_APPROVAL_FORBIDDEN",
          severity: "CRITICAL",
          status: "OPEN",
          title: "Self-approval forbidden",
          explanation: "Writer cannot verify own draft",
          proposedFix: "Use Verification Worker",
          blocking: true,
        },
      ],
      verification: {
        id: newBookId("dver"),
        sceneDraftId: scene.id,
        ok: false,
        lifecycle: "REPAIR_REQUIRED",
        issues: [],
        blocking: true,
        verifierWorkerId,
        writerWorkerId: scene.writerWorkerId,
        createdAt: nowIso(),
        checks: [{ id: "independent", ok: false, detail: "self-verify blocked" }],
      },
      updatedAt: nowIso(),
    };
    next.verification!.issues = next.issues;
    await saveSceneDraft(next);
    return {
      ok: false,
      text: "BLOCKED: independent verifier enforced",
      sceneDraft: next,
    };
  }

  const prose = scene.proposal?.prose || scene.prose;
  let working: SceneDraft = {
    ...scene,
    lifecycle: "VERIFYING",
    verifierWorkerId,
    updatedAt: nowIso(),
  };
  await saveSceneDraft(working);

  const issues = detect(prose);
  const bible = await getBible(scene.bibleId);
  if (bible && scene.inject?.continuityMutateCopy) {
    // Temporary mutated copy — never persist
    const temp = structuredClone(bible);
    if (temp.characters[0]) {
      temp.characters[0] = {
        ...temp.characters[0],
        appearance: `${temp.characters[0].appearance} conflicting green eyes`,
        history: [
          ...temp.characters[0].history,
          {
            id: newBookId("tmp"),
            before: "blue eyes",
            event: "temp inject",
            after: "green eyes",
            source: "DERIVED",
            at: nowIso(),
          },
        ],
      };
    }
    const continuityIssues = runAllContinuityChecks(temp);
    for (const ci of continuityIssues) {
      if (ci.severity === "HIGH" || ci.severity === "CRITICAL") {
        issues.push({
          id: newBookId("dissue"),
          code: (ci.code as DraftIssueCode) || "CHARACTER_FACT_CONFLICT",
          severity: ci.severity,
          status: "OPEN",
          title: ci.title,
          explanation: `Temp continuity (not persisted): ${ci.explanation}`,
          proposedFix: ci.proposedFix,
          blocking: true,
        });
      }
    }
  }

  const blocking = issues.some((i) => i.blocking && i.status === "OPEN");
  const lifecycle = blocking ? "REPAIR_REQUIRED" : "VERIFIED_DRAFT";
  working = {
    ...working,
    lifecycle,
    issues,
    verification: {
      id: newBookId("dver"),
      sceneDraftId: scene.id,
      ok: !blocking,
      lifecycle,
      issues,
      blocking,
      verifierWorkerId,
      writerWorkerId: scene.writerWorkerId,
      createdAt: nowIso(),
      checks: issues.map((i) => ({
        id: i.id,
        ok: !i.blocking,
        detail: i.title,
        code: i.code,
      })),
    },
    updatedAt: nowIso(),
    version: working.version + 1,
  };
  await saveSceneDraft(working);

  return {
    ok: !blocking,
    text: [
      `SceneDraft ${working.id} → ${lifecycle}`,
      `Independent verifier: ${verifierWorkerId}`,
      `Issues: ${issues.length} blocking=${blocking}`,
      "Canon untouched (verifiedMutatesCanon=false)",
    ].join("\n"),
    sceneDraft: working,
  };
}
