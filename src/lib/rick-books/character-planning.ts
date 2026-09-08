import { newBookId, nowIso } from "./ids";
import type { CharacterPlan, RelationshipPlan } from "./stage2-contracts";

export function planProtagonist(opts: {
  bookConceptId: string;
  workingName: string;
  fromHook: string;
  sympathetic?: boolean;
}): CharacterPlan {
  const now = nowIso();
  const id = newBookId("bchar");
  return {
    id,
    bookConceptId: opts.bookConceptId,
    workingName: opts.workingName,
    role: "protagonist",
    goal: "Verify the central problem and act before cost becomes irreversible",
    motivation: opts.sympathetic
      ? "Protect people who will be harmed if the truth stays buried"
      : "Restore integrity / solve the core problem",
    fear: "Being wrong — or being right and destroyed for it",
    need: "Accept that clarity has a personal price",
    wound: "Past moment of institutional betrayal or self-doubt",
    strength: "Pattern recognition; moral stubbornness",
    flaw: "Isolation; over-reliance on competence",
    contradiction: "Needs allies but trusts almost no one",
    voiceMarkers: ["precise", "understated dread", "dry academic edge"],
    secrets: ["Already suspects more than they admit"],
    knowledgeState: "Knows anomaly exists; does not know who benefits",
    arc: {
      id: newBookId("barc"),
      characterId: id,
      startingState: "Competent but contained",
      falseBelief: "If I handle this quietly, I can stay safe",
      pressure: "Evidence mounts; threats close in",
      keyChoices: [
        "Investigate despite warning",
        "Share with one ally",
        "Refuse to bury findings",
      ],
      midpointShift: "Realizes the pattern is intentional",
      lowestPoint: "Public credibility / safety collapses",
      finalChoice: "Tell a costly version of the truth",
      endingState: "Clearer, scarred, less alone",
      themeLink: "Truth vs institutional survival",
    },
    createdAt: now,
    updatedAt: now,
  };
}

export function planOpposition(opts: {
  bookConceptId: string;
}): CharacterPlan {
  const now = nowIso();
  const id = newBookId("bchar");
  return {
    id,
    bookConceptId: opts.bookConceptId,
    workingName: "Opposition Force",
    role: "antagonistic_force",
    goal: "Keep the pattern buried",
    motivation: "Protect power / prevent chaos (self-justified)",
    fear: "Exposure",
    need: "n/a — force, not redemption required",
    wound: "n/a",
    strength: "Access and narrative control",
    flaw: "Underestimates stubborn investigators",
    contradiction: "Claims to protect people while harming them",
    voiceMarkers: ["smooth", "procedural"],
    secrets: ["Who benefits"],
    knowledgeState: "Knows more than protagonist",
    arc: {
      id: newBookId("barc"),
      characterId: id,
      startingState: "Hidden",
      falseBelief: "Control will hold",
      pressure: "Investigation narrows options",
      keyChoices: ["Warn", "Discredit", "Escalate"],
      midpointShift: "Direct interference",
      lowestPoint: "Near success silencing truth",
      finalChoice: "Overreach",
      endingState: "Exposed in part",
      themeLink: "Power prefers quiet lies",
    },
    createdAt: now,
    updatedAt: now,
  };
}

export function defaultRelationships(
  protagonist: CharacterPlan,
  opposition: CharacterPlan,
): RelationshipPlan[] {
  return [
    {
      id: newBookId("brel"),
      characterA: protagonist.workingName,
      characterB: opposition.workingName,
      relationshipType: "hunter/hunted",
      initialState: "Unaware / underestimated",
      conflict: "Truth vs burial",
      change: "Recognition and escalation",
      keyBeats: ["first warning", "public smear", "direct confrontation"],
      endingState: "Partial exposure; lasting distrust",
    },
  ];
}
