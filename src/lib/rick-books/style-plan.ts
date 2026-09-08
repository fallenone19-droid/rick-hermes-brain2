import { newBookId } from "./ids";
import type { ContentBoundaries, StyleGuide, VoiceGuide } from "./stage2-contracts";

export const ANTI_AI_RULES = [
  "No generic intros that restate the chapter title",
  "No constant summarizing of what just happened",
  "Avoid overuse of 'however' / 'moreover' / 'in conclusion'",
  "No over-explaining emotions the scene already shows",
  "Avoid symmetrical paragraph stacks",
  "Vary sentence rhythm; break repetitive cadence",
  "No generic emotional language ('wave of emotion')",
  "No fake profundity / empty aphorisms",
  "Limit rhetorical questions",
  "Distinct voices per character — never same diction for all",
];

export function buildStyleGuide(opts: {
  darker?: boolean;
  fast?: boolean;
  noRomance?: boolean;
}): StyleGuide {
  return {
    id: newBookId("bsty"),
    tone: opts.darker ? "dark, restrained dread" : "tense, clear",
    sentenceTendencies: opts.fast
      ? "shorter sentences under pressure"
      : "mixed; precision over flourish",
    paragraphStyle: "lean; break on turn",
    dialogueStyle: "subtext over speechifying",
    descriptionDensity: "selective sensory",
    humor: "dry, rare",
    violenceLevel: "implied / moderate",
    romanceLevel: opts.noRomance ? "none" : "optional light",
    profanityLevel: "sparse",
    technicality: "accurate enough; never fake jargon",
    readingLevel: "adult general",
    thingsToAvoid: [
      "info-dump lectures",
      "villain monologues",
      "padding travel chapters",
    ],
    antiAiRules: ANTI_AI_RULES,
  };
}

export function buildVoiceGuide(): VoiceGuide {
  return {
    id: newBookId("bvoi"),
    narrativeVoice: "close third, intimate but controlled",
    povDifferences: ["Protagonist precise", "Opposition smoother/bureaucratic"],
    speechPatterns: ["short clauses under stress", "academic diction when safe"],
    lexicalTendencies: ["concrete verbs", "few adverbs"],
    tabooPhrases: ["as if by magic", "little did they know"],
    overusedToAvoid: ["however", "suddenly", "realized"],
  };
}

export function buildBoundaries(noRomance: boolean): ContentBoundaries {
  return {
    violence: "moderate, mostly threat",
    sexualContent: noRomance ? "none" : "fade-to-black only if present",
    language: "sparse",
    religion: "avoid preaching",
    politics: "institutional, not pamphlet",
    trauma: "handle with care; no gratuitous",
    substanceUse: "minimal",
    other: [],
    michaelControls: true,
  };
}
