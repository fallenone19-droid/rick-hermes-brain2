/**
 * Stage 5 editorial detectors — pure functions scanning before/after text
 * (+ optional inject flags) for editorial issues. Never mutate canon.
 * Inject markers mirror Stage 4's convention, e.g. [[POV_SHIFT]].
 */
import { newBookId } from "./ids";
import type {
  EditorialIssue,
  EditorialIssueCode,
  EditorialSeverity,
} from "./stage5-contracts";

function makeIssue(
  code: EditorialIssueCode,
  severity: EditorialSeverity,
  detail: string,
  evidence: string[] = [],
): EditorialIssue {
  const blocking = severity === "HIGH" || severity === "CRITICAL";
  return {
    id: newBookId("eissue"),
    code,
    severity,
    blocking,
    status: "OPEN",
    detail,
    evidence,
  };
}

const MARKERS: Array<{
  re: RegExp;
  code: EditorialIssueCode;
  severity: EditorialSeverity;
  label: string;
}> = [
  { re: /\[\[PLOT_HOLE\]\]/i, code: "PLOT_HOLE", severity: "HIGH", label: "Plot hole" },
  { re: /\[\[MOTIVATION_GAP\]\]/i, code: "MOTIVATION_GAP", severity: "MEDIUM", label: "Motivation gap" },
  { re: /\[\[WEAK_SCENE_PURPOSE\]\]/i, code: "WEAK_SCENE_PURPOSE", severity: "MEDIUM", label: "Weak scene purpose" },
  { re: /\[\[CHAPTER_OBJECTIVE_FAIL\]\]/i, code: "CHAPTER_OBJECTIVE_FAILURE", severity: "HIGH", label: "Chapter objective failure" },
  { re: /\[\[PACING_DRAG\]\]/i, code: "PACING_DRAG", severity: "MEDIUM", label: "Pacing drag" },
  { re: /\[\[PACING_RUSH\]\]/i, code: "PACING_RUSH", severity: "MEDIUM", label: "Pacing rush" },
  { re: /\[\[REPEAT_EXPO\]\]/i, code: "REPEATED_EXPOSITION", severity: "LOW", label: "Repeated exposition" },
  { re: /\[\[REPEAT_EMO\]\]/i, code: "REPEATED_EMOTIONAL_BEAT", severity: "LOW", label: "Repeated emotional beat" },
  { re: /\[\[REPEAT_DESC\]\]/i, code: "REPEATED_DESCRIPTION", severity: "LOW", label: "Repeated description" },
  { re: /\[\[DIALOGUE_SAME\]\]/i, code: "DIALOGUE_SAMENESS", severity: "LOW", label: "Dialogue sameness" },
  { re: /\[\[VOICE_DRIFT\]\]/i, code: "VOICE_DRIFT", severity: "MEDIUM", label: "Voice drift" },
  { re: /\[\[POV_SHIFT\]\]/i, code: "POV_SHIFT", severity: "HIGH", label: "POV shift" },
  { re: /\[\[KNOWLEDGE_LEAK\]\]/i, code: "KNOWLEDGE_LEAK", severity: "HIGH", label: "Knowledge leak" },
  { re: /\[\[TIMELINE_CONFLICT\]\]/i, code: "TIMELINE_CONTRADICTION", severity: "CRITICAL", label: "Timeline contradiction" },
  { re: /\[\[WORLD_RULE\]\]/i, code: "WORLD_RULE_VIOLATION", severity: "CRITICAL", label: "World-rule violation" },
  { re: /\[\[TERM_DRIFT\]\]/i, code: "TERMINOLOGY_DRIFT", severity: "MEDIUM", label: "Terminology drift" },
  { re: /\[\[MISSED_PAYOFF\]\]/i, code: "UNRESOLVED_SETUP_PAYOFF", severity: "HIGH", label: "Unresolved setup/payoff" },
  { re: /\[\[DROPPED_THREAD\]\]/i, code: "DROPPED_THREAD", severity: "HIGH", label: "Dropped thread" },
  { re: /\[\[HIGH_STAKES\]\]/i, code: "HIGH_STAKES_UNSUPPORTED_CLAIM", severity: "HIGH", label: "High-stakes unsupported claim" },
  { re: /\[\[STYLE_HOMOGENIZE\]\]/i, code: "STYLE_HOMOGENIZATION", severity: "MEDIUM", label: "Style homogenization" },
  { re: /\[\[OVER_EDIT\]\]/i, code: "OVER_EDITING", severity: "CRITICAL", label: "Over-editing (explicit marker)" },
];

function wordsOf(text: string): string[] {
  return (text || "")
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean);
}

export function detectMarkerIssues(afterText: string): EditorialIssue[] {
  const issues: EditorialIssue[] = [];
  for (const m of MARKERS) {
    if (m.re.test(afterText)) {
      issues.push(
        makeIssue(m.code, m.severity, `${m.label} detected via marker ${m.re}`, [
          m.re.source,
        ]),
      );
    }
  }
  return issues;
}

/** If afterText removes >70% of beforeText words -> OVER_EDITING CRITICAL blocking. */
export function detectOverEditing(
  beforeText: string,
  afterText: string,
): EditorialIssue[] {
  const beforeWords = wordsOf(beforeText);
  if (!beforeWords.length) return [];
  const afterWords = new Set(wordsOf(afterText));
  const kept = beforeWords.filter((w) => afterWords.has(w)).length;
  const removedRatio = 1 - kept / beforeWords.length;
  if (removedRatio > 0.7) {
    return [
      makeIssue(
        "OVER_EDITING",
        "CRITICAL",
        `Edit removed ~${Math.round(removedRatio * 100)}% of original words (>70% threshold).`,
        [`beforeWords=${beforeWords.length}`, `keptWords=${kept}`],
      ),
    ];
  }
  return [];
}

export function detectEmptyAfterText(afterText: string): EditorialIssue[] {
  if (!afterText || !afterText.trim()) {
    return [
      makeIssue(
        "EMPTY_AFTER_TEXT",
        "CRITICAL",
        "Proposed afterText is empty — blocking.",
      ),
    ];
  }
  return [];
}

/**
 * Run all Stage 5 detectors against a proposed edit's before/after text.
 * Pure — never mutates canon or persistence.
 */
export function runEditorialDetectors(opts: {
  beforeText: string;
  afterText: string;
}): EditorialIssue[] {
  const issues: EditorialIssue[] = [
    ...detectEmptyAfterText(opts.afterText),
    ...detectMarkerIssues(opts.afterText),
    ...detectOverEditing(opts.beforeText, opts.afterText),
  ];
  const seen = new Set<string>();
  const deduped: EditorialIssue[] = [];
  for (const i of issues) {
    const k = `${i.code}::${i.detail}`;
    if (seen.has(k)) continue;
    seen.add(k);
    deduped.push(i);
  }
  return deduped;
}
