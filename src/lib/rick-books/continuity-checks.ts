/**
 * Continuity contradiction / leak / timeline / thread / payoff checks.
 * Detect + explain + propose fix. Never silent autofix.
 */
import type { BookBible, ContinuityIssue, ContinuityMeta } from "./stage3-contracts";
import { baseMeta } from "./continuity";
import { isDroppedThreadCandidate } from "./plot-thread-state";
import { markMissedPayoffs } from "./setup-payoff";
import { detectTerminologyDrift } from "./terminology";
import { travelHoursEstimate } from "./timeline-state";
import { characterKnowsFact } from "./knowledge-state";
import { nowIso, newBookId } from "./ids";

function issue(
  bible: BookBible,
  partial: Omit<
    ContinuityIssue,
    | keyof ContinuityMeta
    | "autoFixed"
    | "issueStatus"
    | "requiresApproval"
  > &
    Partial<
      Pick<
        ContinuityIssue,
        | "issueStatus"
        | "requiresApproval"
        | "affectedChapters"
        | "affectedScenes"
      >
    >,
): ContinuityIssue {
  return {
    ...baseMeta({
      prefix: "biss",
      bookId: bible.bookId,
      blueprintId: bible.blueprintId,
      affectedChapters: partial.affectedChapters,
      affectedScenes: partial.affectedScenes,
    }),
    code: partial.code,
    severity: partial.severity,
    issueStatus: partial.issueStatus || "OPEN",
    title: partial.title,
    explanation: partial.explanation,
    proposedFix: partial.proposedFix,
    requiresApproval: partial.requiresApproval ?? partial.severity === "CRITICAL",
    autoFixed: false,
  };
}

export function checkCharacterFactConflicts(
  bible: BookBible,
): ContinuityIssue[] {
  const issues: ContinuityIssue[] = [];
  const byKey = new Map<string, string[]>();
  for (const f of bible.canonFacts.filter(
    (x) => x.entryType === "CHARACTER" && x.factStatus !== "SUPERSEDED",
  )) {
    const k = f.key;
    const arr = byKey.get(k) || [];
    arr.push(f.value);
    byKey.set(k, arr);
  }
  for (const [key, values] of byKey) {
    const uniq = [...new Set(values.map((v) => v.toLowerCase()))];
    if (uniq.length > 1) {
      issues.push(
        issue(bible, {
          code: "CHARACTER_FACT_CONFLICT",
          severity: "HIGH",
          title: `Character fact conflict: ${key}`,
          explanation: `Conflicting values for ${key}: ${values.join(" | ")}`,
          proposedFix:
            "Choose canonical value via Michael decision or approved retcon. Do not silent-overwrite.",
        }),
      );
    }
  }
  // Appearance history conflicts (e.g. blue vs green eyes)
  for (const c of bible.characters) {
    const eyeMentions = c.history
      .map((h) => h.after)
      .concat([c.appearance])
      .filter((t) => /eyes?/i.test(t));
    const colors = new Set(
      eyeMentions
        .map((t) => t.match(/\b(blue|green|brown|hazel|gray|grey|black)\b/i)?.[1]?.toLowerCase())
        .filter(Boolean) as string[],
    );
    if (colors.size > 1) {
      issues.push(
        issue(bible, {
          code: "CHARACTER_FACT_CONFLICT",
          severity: "HIGH",
          title: `Eye/appearance conflict for ${c.workingName}`,
          explanation: `Appearance mentions conflict: ${[...colors].join(", ")}`,
          proposedFix: "Confirm canonical appearance; retcon older chapters if intentional.",
          affectedChapters: c.history.map((h) => h.chapter).filter(Boolean) as number[],
        }),
      );
    }
  }
  return issues;
}

export function checkKnowledgeLeaks(bible: BookBible): ContinuityIssue[] {
  const issues: ContinuityIssue[] = [];
  for (const scene of bible.scenes) {
    for (const fact of scene.knowledgeChanges) {
      const knower = scene.pov;
      // If scene claims character references a secret before learning
      if (/before learning|too early|not yet known/i.test(fact)) {
        issues.push(
          issue(bible, {
            code: "KNOWLEDGE_LEAK",
            severity: "HIGH",
            title: `Knowledge leak: ${knower}`,
            explanation: `Scene ${scene.sceneId} references knowledge before acquisition: ${fact}`,
            proposedFix: "Move reveal after learnedAt or change POV/reference.",
            affectedChapters: [scene.chapterNumber],
          }),
        );
      }
    }
  }
  // Explicit injected leak markers on knowledge states
  for (const k of bible.characters) {
    for (const ref of k.knowledge) {
      if (/LEAK_BEFORE_LEARNED:/i.test(ref)) {
        const secret = ref.replace(/LEAK_BEFORE_LEARNED:\s*/i, "");
        const knows = characterKnowsFact(
          // rebuild from bible — knowledge embedded in character.knowledge strings
          [],
          k.characterKey,
          secret,
        );
        void knows;
        issues.push(
          issue(bible, {
            code: "KNOWLEDGE_LEAK",
            severity: "HIGH",
            title: `Knowledge leak: ${k.workingName}`,
            explanation: `${k.workingName} references "${secret}" before learning it.`,
            proposedFix: "Delay reference until learnedAt chapter/scene.",
          }),
        );
      }
    }
  }
  return issues;
}

export function checkPovKnowledge(bible: BookBible): ContinuityIssue[] {
  const issues: ContinuityIssue[] = [];
  for (const scene of bible.scenes) {
    for (const risk of scene.continuityRisks) {
      if (/hidden thought|other.*mind|telepathy leak|POV_KNOWLEDGE/i.test(risk)) {
        issues.push(
          issue(bible, {
            code: "POV_KNOWLEDGE_VIOLATION",
            severity: "HIGH",
            title: `POV knowledge violation in ${scene.sceneId}`,
            explanation: risk,
            proposedFix: "Remove inaccessible interiority from close POV.",
            affectedChapters: [scene.chapterNumber],
          }),
        );
      }
    }
  }
  return issues;
}

export function checkTimelineConflicts(bible: BookBible): ContinuityIssue[] {
  const issues: ContinuityIssue[] = [];
  // Impossible travel: paired events same character far cities with short gap
  for (let i = 0; i < bible.timeline.length; i++) {
    for (let j = i + 1; j < bible.timeline.length; j++) {
      const a = bible.timeline[i];
      const b = bible.timeline[j];
      if (!a.location || !b.location) continue;
      const shared = a.participants.filter((p) => b.participants.includes(p));
      if (!shared.length) continue;
      const hours = travelHoursEstimate(a.location, b.location);
      if (hours == null) continue;
      const sameDay =
        a.when.kind === "STORY_DAY" &&
        b.when.kind === "STORY_DAY" &&
        a.when.day === b.when.day;
      const impossibleFlag =
        /IMPOSSIBLE_TRAVEL|same hour|within 1 hour/i.test(
          `${a.event} ${b.event} ${a.duration || ""} ${b.duration || ""}`,
        ) || sameDay;
      if (impossibleFlag) {
        issues.push(
          issue(bible, {
            code: "TIMELINE_CONFLICT",
            severity: "CRITICAL",
            title: `Impossible travel for ${shared.join(", ")}`,
            explanation: `${a.location} → ${b.location} typically needs ~${hours}h; events conflict (${a.event} / ${b.event}).`,
            proposedFix: "Adjust times, locations, or participants.",
            affectedChapters: [a.chapter, b.chapter].filter(Boolean) as number[],
          }),
        );
      }
    }
  }
  // Dead character appearing
  for (const c of bible.characters) {
    if (c.alive !== "DEAD") continue;
    const deathChapter =
      c.history.find((h) => /dies|killed|dead/i.test(h.event + h.after))
        ?.chapter ?? 0;
    for (const scene of bible.scenes) {
      if (
        scene.participants.includes(c.workingName) ||
        scene.participants.includes(c.characterKey)
      ) {
        if (deathChapter && scene.chapterNumber > deathChapter) {
          const intentional = scene.continuityRisks.some((r) =>
            /flashback|ghost|intentional|retcon/i.test(r),
          );
          issues.push(
            issue(bible, {
              code: "DEAD_CHARACTER_APPEARANCE",
              severity: intentional ? "MEDIUM" : "CRITICAL",
              title: `Dead character appears: ${c.workingName}`,
              explanation: `${c.workingName} marked DEAD (ch ${deathChapter}) but appears in chapter ${scene.chapterNumber}.`,
              proposedFix: intentional
                ? "Mark INTENTIONAL_EXCEPTION if flashback/ghost."
                : "Remove appearance or revise death / add approved retcon.",
              affectedChapters: [scene.chapterNumber],
              issueStatus: intentional ? "ACKNOWLEDGED" : "OPEN",
            }),
          );
        }
      }
    }
  }
  return issues;
}

export function checkDroppedThreads(bible: BookBible): ContinuityIssue[] {
  const total = bible.chapterMemories.length || bible.scenes.length || 20;
  return bible.threads
    .filter((t) => isDroppedThreadCandidate(t, total))
    .map((t) =>
      issue(bible, {
        code: "POTENTIAL_DROPPED_THREAD",
        severity: t.threadType === "MAJOR" ? "HIGH" : "MEDIUM",
        title: `Potential dropped thread: ${t.threadId}`,
        explanation: `${t.description} remains ${t.threadStatus} without planned resolution.`,
        proposedFix:
          "Plan resolution chapter, mark ABANDONED_INTENTIONALLY, or advance thread.",
      }),
    );
}

export function checkMissedPayoffs(bible: BookBible): ContinuityIssue[] {
  const last =
    Math.max(0, ...bible.chapterMemories.map((c) => c.chapterNumber)) ||
    bible.chapterMemories.length;
  const marked = markMissedPayoffs(bible.setupsPayoffs, last);
  return marked
    .filter((l) => l.linkStatus === "MISSED")
    .map((l) =>
      issue(bible, {
        code: "MISSED_PAYOFF",
        severity: "HIGH",
        title: `Missed payoff: ${l.setup.slice(0, 60)}`,
        explanation: `Setup planned payoff by ch ${l.plannedPayoffChapter} never paid off.`,
        proposedFix: "Add payoff scene/chapter plan or revise setup status.",
        affectedChapters: [l.setupChapter, l.plannedPayoffChapter].filter(
          Boolean,
        ) as number[],
      }),
    );
}

export function checkWorldRuleViolations(bible: BookBible): ContinuityIssue[] {
  const issues: ContinuityIssue[] = [];
  for (const rule of bible.worldRules) {
    for (const v of rule.knownViolations) {
      const excepted = rule.exceptions.some((e) =>
        v.toLowerCase().includes(e.toLowerCase()),
      );
      if (!excepted) {
        issues.push(
          issue(bible, {
            code: "WORLD_RULE_VIOLATION",
            severity: "CRITICAL",
            title: `World rule violation: ${rule.rule.slice(0, 60)}`,
            explanation: `Violation without exception: ${v}`,
            proposedFix:
              "Add approved exception, revise event, or approved retcon of rule.",
          }),
        );
      }
    }
  }
  return issues;
}

export function checkTerminology(bible: BookBible): ContinuityIssue[] {
  const issues: ContinuityIssue[] = [];
  for (const ch of bible.chapterMemories) {
    for (const t of ch.newTerminology) {
      const drift = detectTerminologyDrift(bible.terminology, t);
      if (drift) {
        issues.push(
          issue(bible, {
            code: "TERMINOLOGY_CONFLICT",
            severity: "MEDIUM",
            title: `Terminology drift: ${t}`,
            explanation: `Saw "${t}" but canon is "${drift.canonicalSpelling}".`,
            proposedFix: "Normalize spelling or approve intentional rename retcon.",
            affectedChapters: [ch.chapterNumber],
          }),
        );
      }
    }
  }
  return issues;
}

export function checkClueFairness(bible: BookBible): ContinuityIssue[] {
  if (!bible.mystery) return [];
  const issues: ContinuityIssue[] = [];
  const required = bible.clues.filter((c) => c.requiredForSolution);
  for (const c of required) {
    if (!c.introducedChapter || !c.observable) {
      issues.push(
        issue(bible, {
          code: "CLUE_FAIRNESS_FAIL",
          severity: "CRITICAL",
          title: `Clue fairness: ${c.clue.slice(0, 50)}`,
          explanation:
            "Required clue missing introduction or not observable — solution may rely on late invention.",
          proposedFix: "Introduce clue earlier and make it observable.",
        }),
      );
    }
  }
  return issues;
}

export function checkResearchFacts(bible: BookBible): ContinuityIssue[] {
  const issues: ContinuityIssue[] = [];
  for (const f of bible.researchFacts) {
    if (f.verification === "VERIFIED" && f.credibility === "UNKNOWN") {
      issues.push(
        issue(bible, {
          code: "RESEARCH_UNVERIFIED",
          severity: "HIGH",
          title: "Invalid verified research fact",
          explanation: f.claim,
          proposedFix: "Unverified claims cannot be marked VERIFIED.",
        }),
      );
    }
    if (
      f.highStake &&
      f.verification !== "VERIFIED" &&
      f.verification !== "EYES_PASSED"
    ) {
      issues.push(
        issue(bible, {
          code: "HIGH_STAKES_UNVERIFIED",
          severity: "HIGH",
          title: `High-stakes fact needs verification: ${f.claim.slice(0, 50)}`,
          explanation:
            "Medical/legal/finance/safety/science claims require verified research before acceptance.",
          proposedFix: "Route through Research Worker + Eyes rules.",
        }),
      );
    }
  }
  return issues;
}

export function runAllContinuityChecks(bible: BookBible): ContinuityIssue[] {
  const all = [
    ...checkCharacterFactConflicts(bible),
    ...checkKnowledgeLeaks(bible),
    ...checkPovKnowledge(bible),
    ...checkTimelineConflicts(bible),
    ...checkDroppedThreads(bible),
    ...checkMissedPayoffs(bible),
    ...checkWorldRuleViolations(bible),
    ...checkTerminology(bible),
    ...checkClueFairness(bible),
    ...checkResearchFacts(bible),
  ];
  // Idempotent by code+title
  const seen = new Set<string>();
  const deduped: ContinuityIssue[] = [];
  for (const i of all) {
    const k = `${i.code}::${i.title}`;
    if (seen.has(k)) continue;
    seen.add(k);
    deduped.push(i);
  }
  return deduped;
}

export function mergeIssues(
  bible: BookBible,
  fresh: ContinuityIssue[],
): BookBible {
  const map = new Map<string, ContinuityIssue>();
  for (const i of bible.issues) map.set(`${i.code}::${i.title}`, i);
  for (const i of fresh) {
    const k = `${i.code}::${i.title}`;
    if (!map.has(k)) map.set(k, i);
  }
  return {
    ...bible,
    issues: [...map.values()],
    updatedAt: nowIso(),
  };
}

/** Test injection helper */
export function injectTestIssueId(): string {
  return newBookId("biss");
}
