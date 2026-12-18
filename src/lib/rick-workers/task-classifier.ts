/**
 * Which kind of worker does a plain-words task need? (Michael, 2026-12-18: "can Rick figure out which worker to put on the task?")
 *
 * The old router took the FIRST keyword that matched, so "Write a script that renames my files" went to the writer and
 * "Analyze the competitor code and implement the same feature" to the researcher. This scores every worker type on the
 * words that really signal it, gives the leading verb extra weight (the first thing asked is the job), ignores what the
 * task says NOT to do and what the thing being built is described to do, and only answers when one type clearly wins.
 * When it is not sure it says so (confidence "none") and the router refuses instead of guessing, so Rick asks.
 *
 * Plain keyword scoring has a ceiling: it cannot understand a sentence. routing-cases.ts is the measure; add every real
 * misroute to it. A model-assisted second opinion for the "none" cases is the next step if that list grows.
 */
import type { WorkerType } from "./types";

export type TaskConfidence = "high" | "medium" | "none";
type Typed = Exclude<WorkerType, "GENERAL">;
const TYPES: Typed[] = ["CODING", "VERIFICATION", "RESEARCH", "WRITING", "ANALYSIS", "MEDIA"];

const MEDIA_NOUNS = "logos?|images?|videos?|thumbnails?|voiceovers?|animations?|photos?|pics?|pictures?|banners?|icons?|posters?|artwork|illustrations?|mockups?";
const NOT_OBJECT = `(?:(?!\\b(?:for|${MEDIA_NOUNS}|chapter|post|email|description|reply|newsletter|article)\\b)[^.?!]){0,30}`;
const CODE_NOUNS = "app|apps|application|website|web ?site|site|tool|bot|program|calculator|game|extension|plugin|feature|toggle|button|widget|dashboard|software|saas|function|module|page|script|api|server|library|cli|box|form|field|menu|link|tab|screen|checkout|cart|login|signup|search|upload|download|filter|section|version|prototype|mvp|demo|clone|extension|python thing|macro|automation|scraper";

/** [pattern, weight]: how strongly a phrase says "this is that kind of work". */
const TERMS: Record<Typed, Array<[RegExp, number]>> = {
  CODING: [
    [/\b(implement\w*)\b/, 5],
    [/\b(refactor\w*|debug\w*|patch\w*|compil\w+|endpoint|codebase|source code|pull request|stack trace|backend|frontend|programming)\b/, 4],
    [/\balgorithm\b/, 1],
    [/\b(bugs?|crash(?:es|ed|ing)?|unit tests?)\b/, 4],
    [new RegExp(`\\b(?:build|make|create|develop|code|program|add|need|want|get|give me)\\b(?!\\s+sure\\b)${NOT_OBJECT}\\b(?:${CODE_NOUNS})\\b`), 4],
    [/\bwrite\b(?:(?!\b(?:for|documentation|readme|chapter|article|post|email|description|reply|newsletter|blurb|story|essay|conduct)\b)[^.?!]){0,25}\b(scripts?|programs?|functions?|code|apps?|bots?|tools?|tests?|modules?|class(?:es)?|quer(?:y|ies)|python \w+|javascript \w+|macro|extension)\b/, 4],
    [/\b(python|javascript|typescript|html|css|node\.?js|react)\b/, 3],
    [/\bscripts?\b/, 3],
    [/\b(?:slow\w*|sluggish|laggy|loads? (?:slow\w*|forever)|takes? (?:forever|ages|\d+ seconds?))\b/, 3],
    [/\bwhat'?s? (?:is )?wrong\b/, 4],
    [/\b(does nothing|does ?n'?t work|not working|broken|stutters?|freez\w+|glitch\w*|shows? nothing|won'?t (?:load|open|work))\b/, 3],
    [/\bspeed (?:it |this |that )?up\b/, 3],
    [/\b(?:review|go (?:thru|through)|audit|look (?:at|over)|check)\b[^.?!]{0,30}\bcode\b/, 4],
    [/\b(app|apps|website|web ?site|site|bot)\b/, 1],
    [/\b(code|sql|regex|git|repo|repository|api)\b/, 3],
    [/\b(faster|slower|performance|optimi[sz]e\w*|lag\w*)\b/, 2],
    [/\b(security problems?|vulnerabilit\w+)\b/, 1],
    [/\bfix\b/, 1],
  ],
  VERIFICATION: [
    [/\b(verify|verification|test suite|regression|sanity check|double[- ]check|confirm)\b/, 4],
    [/\b(qa|acceptance|e2e|end[- ]to[- ]end)\b/, 5],
    [/\bdid\b[^.?!]{0,30}\bbreak\b/, 4],
    [/\bclick around\b/, 3],
    [/\banything (?:break|breaks|broke|is broken|wrong|looks wrong)\b/, 3],
    [/\b(run|rerun|re-run)\b[^.?!]{0,12}\b(tests?|checks?)\b/, 4],
    [/\bmake sure\b/, 4],
    [/\bnothing (?:else )?(?:broke|is broken|got broken)\b/, 4],
    [/\bsmoke (?:tests?|checks?)\b/, 4],
    [/\b(?:see if|run through|just try)\b/, 3],
    [/\bas an? (?:\w+ )?(?:customer|user|buyer)\b/, 3],
    [/\bafter (?:the |my |yesterday'?s? )?(?:last )?(?:update|changes?|edit|fix|deploy\w*)\b/, 3],
    [/\bcheck (?:that|whether|if)\b/, 4],
    [/\bstill (?:work\w*|add\w*|load\w*|pass\w*|run\w*|show\w*|send\w*)\b/, 3],
  ],
  RESEARCH: [
    [/\b(research\w*|investigat\w+|find out|look up|look into|learn about|sources?|evidence)\b/, 4],
    [/\b(why|what) (?:do|are) people\b/, 4],
    [/\bcheck (?:what|how|who|which)\b/, 4],
    [/\bfind\b[^.?!]{0,15}\b(data|info|information|stats|numbers|basics)\b/, 4],
    [/\b(?:how (?:does|do|is|are)|what are|who are|who is|why (?:do|does)|what(?:'?s| is) (?:the|a|an|their|current)\b)\b/, 3],
    [/\bhow (?:much|many|long|often)\b/, 3],
    [/\b(?:rules?|policy|policies|requirements?) (?:about|for|on|of)\b/, 3],
    [/\blearn(?:ing)?\b/, 3],
    [/\b(competitors?|trend\w*|market|niche\w*|study|survey|other shops|other sellers|top sellers|basics)\b/, 2],
  ],
  WRITING: [
    [/\b(draft|rewrite|proofread|copy-?edit\w*)\b/, 4],
    [/\b(chapter|article|blog|essay|newsletter|reply|descriptions?|e-?mail|letter|story)\b/, 4],
    [/\b(blurb|titles?|title ideas?|title options?|tagline|slogan|headline|tweets?|threads?|social posts?)\b/, 4],
    [/\bcome up with\b/, 2],
    [/\b(documentation|readme|grammar|wording|about page)\b/, 3],
    [/\bwrite\b/, 2],
    [/\b(tone|sounds)\b/, 1],
  ],
  ANALYSIS: [
    [/\b(compar\w+|analy[sz]\w+|evaluat\w+|prioriti[sz]e|rank\w*|pros and cons|which is better|synthesi[sz]e|forecast|trade-?offs?)\b/, 4],
    [/\bshould i\b/, 4],
    [/\b(?:is it )?better to\b|\bweigh (?:it )?up\b/, 4],
    [/\bwhich (?:of|one|should|is)\b/, 3],
    [/\b(?:summari[sz]e|recommendations?|findings)\b/, 3],
    [/\b(?:analytics|stats|numbers|metrics|revenue)\b/, 2],
    [/\bworth (?:it|putting|doing|paying)\b/, 4],
    [/\bwhat to do about\b/, 3],
    [/\bwhat(?:'?s| is) working\b|\bwhat to cut\b|\btell me (?:why|which|where)\b/, 4],
    [/\bturn\b[^.?!]{0,30}\b(?:plan|strategy|recommendations?)\b/, 4],
    [/\brecommend\w*\b|\bbased on\b/, 3],
    [/\b(strategy|decide|decision)\b/, 3],
    [/\bwhat to do next\b/, 2],
  ],
  MEDIA: [
    [new RegExp(`\\b(${MEDIA_NOUNS}|voiceover|audio|music|render\\w*|mockup)\\b`), 4],
    [/\b(trim|clips?|footage|recording|subtitles?|vertical)\b/, 4],
    [/\bremove (?:the )?background\b/, 5],
    [/\b(captions?|cover)\b/, 3],
    [/\b(design|generate)\b/, 1],
  ],
};

/** The first word that names the job, per type: only counts when the type already has real evidence (so "Make it better" stays unsure). */
const LEAD: Record<Typed, RegExp> = {
  CODING: /^(?:build|make|create|develop|code|program|implement|refactor|debug|add|write|fix|review)\b/,
  VERIFICATION: /^(?:verify|check|run|smoke|confirm|test|did|do an? (?:quick |full )?(?:qa|acceptance|sanity|smoke))\b/,
  RESEARCH: /^(?:research|investigate|find|look|learn|study|check (?:what|how|who|which)|how (?:does|do|is|are)|what\b(?! should)|why (?:do|does)|who\b)/,
  WRITING: /^(?:write|draft|rewrite|proofread|copy-?edit|edit)\b/,
  ANALYSIS: /^(?:compare|rank|analy[sz]e|evaluate|prioriti[sz]e|synthesi[sz]e|should)\b/,
  MEDIA: /^(?:design|generate|render|create|make|edit|animate)\b/,
};
const LEAD_BONUS = 3;

/** The capabilities each type needs from a worker (unchanged from the first router; the registry's workers declare these). */
export const TYPE_CAPABILITIES: Record<Typed, string[]> = {
  RESEARCH: ["research"],
  CODING: ["implement", "patch"],
  VERIFICATION: ["local_ui_verify", "run_tests", "acceptance_check"],
  WRITING: ["draft_section", "documentation"],
  ANALYSIS: ["compare_opportunities", "synthesize_findings"],
  MEDIA: ["media_generate"],
};

export type TaskClassification = {
  type: WorkerType;
  caps: string[];
  confidence: TaskConfidence;
  scores: Record<Typed, number>;
  reason: string;
};

/** What the task says not to do ("don't write code", "no images needed") must not count toward any type. */
function stripNegated(text: string): string {
  return text.replace(/\b(?:don'?t|do not|never|without|no need to|instead of|rather than|no)\b[^,.;?!]*/g, " ");
}

/** For "build a tool that researches competitors", what the thing DOES is not the job; building it is. */
function focus(text: string): string {
  if (/^(?:build|make|create|develop|write|add|code|program)\b/.test(text)) {
    const cut = text.search(/\b(?:that|which|who)\b/);
    if (cut > 0) return text.slice(0, cut);
  }
  return text;
}

export function classifyTask(objective: string): TaskClassification {
  let text = String(objective || "").toLowerCase().replace(/\s+/g, " ").trim();
  text = text.replace(/^(?:(?:hey|ok|okay)[,\s]+)?(?:rick[,:]?\s+)?(?:please\s+)?(?:(?:can|could) (?:you|u)\s+|can u\s+)?(?:i (?:wanna|want to|need to|need|would like to)\s+|need\s+)?/, "");
  text = text.replace(/\bcode of conduct\b/g, "conduct policy").replace(/\banaly[sz]e (whether|if)\b/g, "check $1");
  text = text.replace(/\bscripts? (?:for|of) (?:my |the |a )?(video|short|shorts|podcast|episode|youtube|ad|talk|presentation|intro)\b/g, "story $1");
  // a thing being built or fixed is not the job: "the research feature", "the video player"
  text = text.replace(/\b(?:research|video|image|thumbnail|logo|analysis|writing)\s+(feature|button|page|tool|bot|app|player|plugin|section|module)\b/g, "$1");
  text = focus(stripNegated(text).trim());
  const scores = Object.fromEntries(TYPES.map((t) => [t, 0])) as Record<Typed, number>;
  for (const t of TYPES) {
    for (const [re, w] of TERMS[t]) if (re.test(text)) scores[t] += w;
  }
  for (const t of TYPES) if (scores[t] >= 2 && LEAD[t].test(text)) scores[t] += LEAD_BONUS;
  const ranked = [...TYPES].sort((a, b) => scores[b] - scores[a]);
  const top = scores[ranked[0]!];
  const margin = top - scores[ranked[1]!];
  const second = scores[ranked[1]!];
  // Two kinds both have real evidence and it is close: a wrong dispatch costs more than a question, so ask (measured on
  // never-tuned sets: confident mistakes 10 -> 6 for about 3 points of accuracy).
  const ambiguous = second >= 3 && margin < 3;
  const confidence: TaskConfidence = ambiguous ? "none" : top >= 4 && margin >= 2 ? "high" : top >= 3 && margin >= 1 ? "medium" : "none";
  const board = ranked.filter((t) => scores[t] > 0).map((t) => `${t}=${scores[t]}`).join(" ") || "no signals";
  if (confidence === "none") {
    const why = ambiguous ? `both ${ranked[0]} and ${ranked[1]} fit` : "not sure which kind of work this is";
    return { type: "GENERAL", caps: [], confidence, scores, reason: `not sure which kind of work this is: ${why} (${board})` };
  }
  const type = ranked[0]!;
  return { type, caps: TYPE_CAPABILITIES[type], confidence, scores, reason: `${confidence} confidence: ${board}` };
}
