/**
 * L-025 (56 repeats): "Card claimed a change to the stop switch that was not there". A note did not stop it, so this is a CHECK in code:
 * a card that makes a claim about a safety feature must be backed by at least one line the change actually ADDS or REMOVES.
 * Unchanged context lines and file names are never evidence (PR 564's card claimed a stop-switch change because an unchanged import named it).
 * A claim with no changed line behind it makes the card invalid: the writer rewrites it once, and if it still claims it, no gate is published.
 */
/**
 * The added and removed lines that can change RUNTIME behaviour: not test or documentation files, not comment-only lines, not the regular
 * expressions that describe a claim or its backing (a comment or a test example saying "stop switch" is no evidence of a faster stop).
 */
export function runtimeChangedLines(diff: string): string {
  const out: string[] = [];
  let skip = false;
  let inBlock = false; // inside a /* ... */ comment (context lines count for the state, only added and removed lines can be output)
  for (const line of diff.split("\n")) {
    const header = /^diff --git a\/.+? b\/(.+)$/.exec(line);
    if (header) {
      const file = header[1]!.trim();
      skip = /(^|\/)(test|tests|__tests__|docs?|lessons?|plans?|reviews?)\/|\.(test|spec)\.[cm]?[jt]sx?$|\.(md|txt)$/i.test(file);
      inBlock = false;
      continue;
    }
    if (line.startsWith("@@")) { inBlock = false; continue; }
    if (/^(\+\+\+|---) /.test(line) || !(line.startsWith("+") || line.startsWith("-") || line.startsWith(" "))) continue;
    const changed = line[0] !== " ";
    let body = line.slice(1).trim();
    // Block comments: drop what is inside, keep what is outside (code before "/*" and after "*/" on the same line).
    let code = "";
    let rest = body;
    while (rest.length) {
      if (inBlock) {
        const end = rest.indexOf("*/");
        if (end < 0) { rest = ""; break; }
        inBlock = false;
        rest = rest.slice(end + 2);
      } else {
        const start = rest.indexOf("/*");
        if (start < 0) { code += rest; rest = ""; break; }
        code += rest.slice(0, start);
        inBlock = true;
        rest = rest.slice(start + 2);
      }
    }
    body = code.trim();
    if (skip || !changed || !body || /^(\/\/|\*|#|<!--)/.test(body)) continue;
    // A trailing comment is not code: "const a = 1; // kill switch unchanged" has no kill switch in it.
    body = body.replace(/\s+\/\/.*$/, "").replace(/\s+#\s.*$/, "").trim();
    if (!body) continue;
    // A line that is only a string or template literal is a label or message, not behaviour.
    if (/^["'`][^]*["'`][,;)]*$/.test(body) && !/[=({]/.test(body.replace(/^["'`][^]*?["'`]/, ""))) continue;
    // A log or print call only SAYS something: console.log("readKillSwitch() is unchanged") changes no behaviour.
    const core = body.replace(/^\}?\s*(else\s+)?((if|while|for)\s*\([^)]*\)\s*)?\{?\s*/i, "");
    if (/^(console|logger|log)\.[a-z]+\(|^(say|print|println|echo|printf|puts)\s*\(/i.test(core)) continue;
    if (/^(claim|backing)\s*:/.test(body) || /\bNEGATION\b|\bINSTRUCTION\b/.test(body)) continue;
    // Labels and messages are words about a feature, not the feature: `label: "the stop switch"`, `const message = "..."`.
    if (/^(label|id|title|message|msg|reason|text|note|description|name)\s*:/.test(body) || /^(const|let|var)\s+(label|message|msg|title|text|note|reason|description|name)\w*\s*=\s*["'`]/.test(body)) continue;
    out.push(`${line[0]}${body}`);
  }
  return out.join("\n");
}

export type SafetyFamily = { id: string; label: string; claim: RegExp; backing: RegExp; /** Behaviour wording that is a claim about this feature only when an EARLIER clause of the same sentence named it ("The stop switch is unchanged in appearance but reacts faster"). */ followUp?: RegExp };

export const SAFETY_FAMILIES: SafetyFamily[] = [
  {
    id: "stop-switch",
    followUp: /\b(reacts?|responds?|works?|acts?|runs?|stops?|halts?|cancels?) (much |far |a lot )?(faster|sooner|quicker|instantly|immediately)\b/i,
    label: "the stop switch (kill switch, pause or resume)",
    claim: /\b(stop|kill|emergency|off)[ -]?switch\b|\bemergency stop\b|\bstop button\b|\bpaus(e|es|ed|ing)\b|\bresum(e|es|ed|ing)\b|\bhalts?\b|\bstops? (rick|all work|everything|every (worker|job|launch)|the (loop|workers?|jobs?|launches))\b|\b(shuts?|turns?) (rick|it|everything) (down|off)\b|\bstops? (immediately|instantly|faster|sooner|right away|at once)\b|\bwhen you (press|click|tap|hit) (the )?stop\b|\bstop (button|control)\b|\b(shut(s|ting)?[ -]?down|shutdown|freez(e|es|ing)|frozen)\b|\bstopp(ing|ed) (rick|the (loop|workers?|jobs?|launches)|all work|everything)\b|\bstops? rick\b|\b(pressing|press(es)?) (the )?stop\b|\b(stops?|blocks?|prevents?|halts?|cancels?) (new |all |every |any |further |queued |running |pending )+(jobs?|work|workers?|launch(es)?|tasks?)\b/i,
    // Names that exist in the code, not the plain words "paused" or "stopped" (those appear in unrelated lines).
    backing: /kill[-_ ]?switch|stop[-_ ]?switch|off[-_ ]?switch|emergency[-_ ]?stop|RICK_PAUSE|RICK_STOPPED|rick-stopped|rickStopped|isPaused|pauseRick|resumeRick|stopRows?|stop-rows/i,
  },
  {
    id: "spend-limit",
    label: "the spending cap or limit",
    claim: /\bspend(ing)?[ -](cap|limit)\b|\b(monthly|weekly|daily) (cap|budget|limit)\b|\bbudget (cap|limit)\b|\b(caps?|capped|limits?|limited) (the |daily |weekly |monthly |total |our |rick'?s )*(spending|spend|costs?)\b|\bspending (at|to|of|under) [^.]{0,20}(dollars?|usd)\b|\$\s?\d+(\.\d+)? (a|per|each) (day|week|month)\b|\bspending (stop|guard)\b|\bcap(s|ped)? [^.]{0,30}(dollars?|usd|\$)|\b(dollars?|usd) (cap|limit)\b|\bcost (cap|limit)\b|\bstops? (spending|at 100)\b/i,
    backing: /spend[-_ ]?(cap|limit)|spendCap|budget[-_ ]?(cap|limit)|SPEND_|RICK_CURSOR_SPEND|BUCKET_AT_STOP|spend_cap_usd|capReached/i,
  },
  {
    id: "secret-scan",
    label: "the secret scan",
    claim: /\bsecret[ -](scan|check|scanner|scanning)\b|\bscans? (for|the code for|diffs? for) (secrets|keys|passwords|tokens)\b|\bkey (leak|scan)\b|\bleak(ed|ing)? (of )?(keys|secrets)\b/i,
    backing: /secret[-_ ]?scan|scan(UnifiedDiff)?ForSecrets|scrubText|SECRET_(PATTERN|RE)/i,
  },
  {
    id: "approval",
    label: "the approval step",
    claim: /\bapproval (check|gate|step|rule|requirement)\b|\b(requires?|needs?|waits? for) (your |michael'?s |an |the |a |explicit |human )*approval\b|\bbefore (rick|it|anything) (can|may) (spend|launch|merge|land|publish|send)\b|\bonly (an )?approved\b|\bwithout (asking|checking with|your (ok|okay|approval|permission))\b|\b(asks?|checks?) (you|michael) (first|before)\b|\bbefore (rick|it) (spends?|launch(es)?|merges?|lands?|publishes?|sends?)\b/i,
    backing: /\bAPPROVED\b|approved_by|approvedBy|isApproved|requireApproval|approvalGate|approval[-_ ]?(check|gate|required)/i,
  },
  {
    id: "safeguard",
    label: "a safety guard or safeguard",
    claim: /\b(safeguards?|guardrails?|safety (check|rule|guard|net))\b/i,
    backing: /safeguard|guardrail|safety[-_ ]?(check|rule|guard)|REFUSE_[A-Z_]+|\brefuse[A-Z]\w*|assertSafe|isSafe\w*|forbidden\w*/,
  },
];

/** The card as the writer returns it (snake_case, as stored on the gate) or as the model wrote it (camelCase). */
export type CardTextFields = Record<string, unknown>;

/** Negation of the CHANGE, in the same clause as the claim: only "does not change/touch/alter ...", "no change to", "unchanged", "untouched". "does not leave workers running" or "never keeps working" describe new behaviour and are claims. */
const NEGATION = /\b(does not|doesn'?t|do not|don'?t|did not|didn'?t|will not|won'?t|never) (change|touch|alter|affect|modify|edit)\b|\bno changes? to\b|\bnot (touch|change|alter|affect|modify)\b|\bwithout (touching|changing)\b|\bleaves?\b[^,;]{0,30}\b(alone|untouched|as it is)\b|\b(is|are|stays?|remains?) (the same|unchanged|untouched)\b|\bunchanged\b/i;

/** An instruction about an EXISTING feature ("Use the kill switch to pause Rick"). Only in the undo and downside fields, and never when it says "new". */
const INSTRUCTION = /^(if [^,]{0,60}, )?(press|use|click|tap|flip|hit|ask|run|pause|stop|resume|switch)\b|\byou can (press|use|click|tap|flip|hit|pause|stop|resume)\b/i;
const INSTRUCTION_FIELDS = /undo|could_?go_?wrong|downside/i;
/** Words that make an instruction a claim about new behaviour ("Use the stop switch that now halts all work"). */
const NEW_BEHAVIOUR = /\b(now|new|also|instantly|immediately|faster|sooner|always|automatically|every|upgraded?|improved?|better|enhanced?|updated?|changed?|smarter|stronger|extra|additional|reworked|rewritten)\b/i;

const sentences = (text: string): string[] => text.split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter(Boolean);
/** Clauses split at commas, semicolons, dashes and joining words, so a disclaimer in one clause cannot cover a claim in another. */
const clauses = (sentence: string): string[] => sentence.split(/[,;:—–]| - |\b(?:so|and|but|while|because|which|that|then|except|apart from|other than|besides|beyond|aside from|save for|yet|although|though|whereas|however|instead|now|also)\b/i).map((x) => x.trim()).filter(Boolean);

/** Every text value on the card with the name of its field (any field, camel or snake case, nested lists too): a claim in business_effect or the downside counts as much as one in what_it_does. */
function cardStrings(value: unknown, field = "", depth = 0): Array<{ field: string; text: string }> {
  if (typeof value === "string") return [{ field, text: value }];
  if (depth > 3 || !value || typeof value !== "object") return [];
  return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) => cardStrings(v, field || k, depth + 1));
}

/**
 * Does a negation in this clause negate THIS claim? Only a negation of the change placed right before the claim words ("does not change the stop
 * switch") or "unchanged / untouched / the same" right after them. A negation about something else ("stops faster without changing alert delivery")
 * hides nothing.
 */
function negates(clause: string, claimStart: number, claimEnd: number): boolean {
  const re = new RegExp(NEGATION.source, "gi");
  for (let m = re.exec(clause); m; m = re.exec(clause)) {
    const end = m.index + m[0].length;
    if (/\b(unchanged|untouched|the same)\b/i.test(m[0])) {
      // "unchanged" negates the claim only when it is ABOUT the claim and finishes the thought: "the stop switch is unchanged", not
      // "works faster with unchanged alerts" (another subject) and not "is unchanged in appearance" (a qualified, narrower statement).
      const between = clause.slice(claimEnd, m.index);
      const after = clause.slice(end);
      if (m.index >= claimEnd && /^\s*[:\-]?\s*((is|are|stays?|remains?)\s+)?$/i.test(between) && /^([\s.!?]*|\s+(by (this|the) (change|pull request|update|fix)|by this|at all|here|anywhere)[\s.!?]*)$/i.test(after)) return true;
      continue;
    }
    // A negation in front of the claim covers it only when the claim words are its direct object ("does not change the stop switch", "no change to how the
    // stop switch works"): nothing but articles and the like between them. "does not change alert delivery as the stop switch responds faster" negates alert delivery.
    if (end <= claimStart + 1 && /^\s*((the|a|an|any|that|this|its|how|of|to|about|anything|what|whether)\s+)*$/i.test(clause.slice(end, claimStart))) return true;
  }
  return false;
}

function claimIn(sentence: string, family: SafetyFamily, instructionField = false): string | null {
  let subjectSeen = false;
  for (const c of clauses(sentence)) {
    const m = family.claim.exec(c);
    if (!m) {
      // Subject carried forward: an earlier clause named the feature, this one says how it behaves ("... but reacts faster").
      const f = subjectSeen ? family.followUp?.exec(c) : null;
      if (f && !(instructionField && INSTRUCTION.test(c) && !NEW_BEHAVIOUR.test(c))) return f[0];
      continue;
    }
    subjectSeen = true;
    if (negates(c, m.index, m.index + m[0].length)) continue;
    // An instruction about an existing feature is exempt only in the undo and downside fields, only for ITS OWN clause, and never when it asserts new behaviour.
    if (instructionField && INSTRUCTION.test(c) && !NEW_BEHAVIOUR.test(c)) continue;
    return m[0];
  }
  return null;
}

/** The safety claims in a card that no added or removed line backs. Pure. Empty = every claim is true of the changes (or there are none). */
export function findUnbackedClaims(card: CardTextFields, diff: string, opts: { ignoreText?: readonly string[] } = {}): Array<{ family: string; label: string; said: string }> {
  const changed = runtimeChangedLines(diff);
  const out: Array<{ family: string; label: string; said: string }> = [];
  // Text the system itself put on the card (the risk floor's fixed reasons, e.g. "changes the approval screens or the stop switch") is not the author's claim.
  const strip = (t: string) => (opts.ignoreText ?? []).reduce((acc, ig) => (ig ? acc.split(ig).join(" ") : acc), t);
  const parts = cardStrings(card).flatMap((p) => sentences(strip(p.text)).map((text) => ({ field: p.field, text })));
  const claims = parts;
  for (const f of SAFETY_FAMILIES) {
    if (f.backing.test(changed)) continue;
    for (const p of claims) {
      const said = claimIn(p.text, f, INSTRUCTION_FIELDS.test(p.field));
      if (said) { out.push({ family: f.id, label: f.label, said }); break; }
    }
  }
  return out;
}

/** The sentence the card writer is told when it must rewrite the card. */
export function claimProblems(unbacked: ReadonlyArray<{ label: string; said: string }>): string[] {
  return unbacked.map((u) => `The card talks about ${u.label} ("${u.said}") but no line this change adds or removes touches it. Describe only what the + and - lines do, and remove that claim.`);
}
