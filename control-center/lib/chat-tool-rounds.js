/**
 * How long one chat message may keep using tools, and what happens when it has to stop.
 *
 * One "step" is one round of the tool loop: the model asks for one or more tool calls, they run, it sees the results.
 * The limit exists so a stuck model cannot loop for hours on one message (every step is a paid model call for Rick,
 * and holds the 3090 for Morty). It used to be 25, which a real build runs past, and at the limit the chat just
 * printed "(stopped after 25 tool rounds without a final answer)". Now:
 *
 *   - the limit is 150 steps (CHAT_MAX_TOOL_ROUNDS, kept between 5 and 500);
 *   - a stuck model, the thing the limit is really for, is caught early: the same step, or the same short cycle of
 *     up to three steps (A, B, A, B ...), coming back with the same results 4 times in a row stops the run. A step
 *     whose output changes every time (a clock, a process id) is not caught this way; the limit still catches it;
 *   - the nudge (2026-12-22, after Morty re-ran run_tests/git/plan/deliver for 90 steps on a finished job): the same
 *     call with the same arguments, run a third time with nothing changed on disk in between, is not run; the model
 *     is told to answer now or do a different step instead. After 5 such nudges in one message the run wraps up;
 *   - the read rule (2026-12-29, after 45 of 86 steps of a live build were re-reads of unchanged files in varying
 *     wording): a file (or folder listing, or search) already read twice since the last change is not read again,
 *     whatever the command; the model is told the content is above. 10 such refusals with no change in between wrap the run up;
 *   - either way the model gets ONE last turn with no tools to say what it finished, what is left and what failed.
 *     If that turn fails or comes back empty, a plain sentence with the list of the last steps is used. A model
 *     server error in the middle of the work ends the same way. The chat never ends on a bare stop line;
 *   - on a long run the conversation is kept inside a size budget before each model call (compactOldSteps): older
 *     tool results and older tool-call arguments (a written file's content) are shortened, and if that is not
 *     enough the oldest steps are replaced by one short note listing them. The newest two steps always stay whole.
 *
 * The work done before the stop is real and stays; "keep going" in the next message carries on from it.
 */
export const DEFAULT_MAX_TOOL_ROUNDS = 150;
export const SAME_STEP_LIMIT = 4;
export const LONGEST_CYCLE = 3;

export function maxToolRounds(env = process.env) {
  const n = Number.parseInt(String(env.CHAT_MAX_TOOL_ROUNDS ?? ""), 10);
  if (!Number.isFinite(n)) return DEFAULT_MAX_TOOL_ROUNDS;
  return Math.min(500, Math.max(5, n));
}

/** The first `n` characters, never ending in half of a two-part character (an emoji), which some servers reject. */
export function cutText(text, n) {
  const s = String(text ?? "");
  if (s.length <= n) return s;
  const last = s.charCodeAt(n - 1);
  return s.slice(0, last >= 0xd800 && last <= 0xdbff ? n - 1 : n);
}

/**
 * Watches for the run going in circles. `note(calls)` takes one round's calls as [{ name, args, out }] and answers
 * true once the last rounds are the same cycle of 1 to LONGEST_CYCLE rounds (same calls, same arguments, same
 * results) repeated SAME_STEP_LIMIT times in a row.
 */
/** Tool calls that change something on disk; after one of these, running the same check again is fair. */
const CHANGING_TOOLS = new Set(["write_file", "edit_file", "apply_sandbox_changes", "add_dependency", "build_android", "workers", "make_design_system", "scaffold_app", "pictures"]); // workers: a finished worker may have changed files
const READ_ONLY_CMDS = /^(ls|ll|cat|less|more|head|tail|wc|grep|egrep|fgrep|rg|find|pwd|echo|printf|tree|stat|file|which|type|du|df|date|whoami|uname|env|printenv|nl|sort|uniq|cut|tr|awk|diff|jq|basename|dirname|realpath|readlink|true|test|\[|npm\s+(ls|list|view|info)|git\s+(status|log|diff|show|branch|ls-files)|node\s+--check|python3?\s+-m\s+py_compile)(\s|$)/;
/**
 * A shell command that only reads: every segment (split on && || ; |) is a read-only command, a leading `cd` is
 * fine, `sed` without -i is fine, and nothing is redirected into a file (`2>/dev/null`, `2>&1`, `>/dev/null` are
 * fine). 2026-12-29: Morty's build-time reads were compound lines (`cd X && sed -n '1,120p' app.js; echo ===; cat
 * index.html`); the old single-command regex called each one a change, which cleared the repeat counter every time,
 * so 45 of 86 steps of the live CustomerHub build were re-reads of unchanged files and the nudge never fired.
 */
export function isReadOnlyShell(command) {
  const cmd = String(command || "").trim();
  if (!cmd) return false;
  if (/\$\(|`/.test(cmd)) return false; // substitutions can hide anything
  if (/(^|[^2&])>(?!\s*(\/dev\/null|&[12]))/.test(cmd) || /\d?>>/.test(cmd)) return false; // writing into a file
  const unquoted = cmd.replace(/'[^']*'|"(?:[^"\\]|\\.)*"/g, "Q"); // a | or ; inside quotes (grep "a\|b") is not a separator
  const segments = unquoted.split(/\s*(?:&&|\|\||;|\|)\s*/).map((x) => x.trim()).filter(Boolean);
  for (const seg of segments) {
    if (/^cd\s/.test(seg) || seg === "cd") continue;
    if (/^sed\s/.test(seg)) { if (/\s-[a-zA-Z]*i|--in-place/.test(seg)) return false; continue; }
    if (/^xargs\s+(cat|grep|head|wc|ls)\b/.test(seg)) continue;
    if (/^(python3?\s+-c|node\s+-e)\s/.test(seg) && !WRITEY_CODE.test(cmd)) continue; // 01-01: a python/node one-liner that only reads and prints is a read (Muse used them to slip past the read rule: every such "change" reset the counts)
    if (!READ_ONLY_CMDS.test(seg)) return false;
  }
  return true;
}
const WRITEY_CODE = /\bwrite|open\([^)]*['"][wax]|\bremove\(|\bunlink|\brename|\bmkdir|\brmtree|\bsubprocess|os\.system|\bshutil|\bexec|\bspawn|\bchmod|\btruncate|\bappendFile|\bcopyFile|\brm\(|\bsymlink/i;
const READ_ONLY_SHELL = { test: isReadOnlyShell };
/**
 * What a read-only call reads: file paths (and search terms), so re-reading the same unchanged file can be counted
 * across differently-worded calls (`sed -n '1,100p' app.js` then `cat app.js` then `head -n 200 app.js`).
 */
const PATH_TOKEN = /(?:^|[\s='"])((?:\.{0,2}\/)?(?:[\w.@-]+\/)*[\w.@-]+\.(?:js|mjs|cjs|ts|tsx|jsx|json|html|htm|css|md|txt|yml|yaml|toml|py|sh|sql|xml|svg|env|lock|gradle|kts|java|kt))(?=$|[\s;'"&|)])/g;
export function readTargets(name, args) {
  const a = args && typeof args === "object" ? args : {};
  if (name === "read_file") return a.path ? [String(a.path)] : [];
  if (name === "list_files") return a.folder ? [`list:${a.folder}`] : [];
  if (name === "search_code") return a.pattern ? [`search:${a.folder || ""}:${a.pattern}:${a.glob || ""}`] : [];
  if (name === "run_shell" && isReadOnlyShell(a.command)) {
    const cmd = String(a.command);
    const dir = /^\s*cd\s+([^\s;&|]+)/.exec(cmd)?.[1] || "";
    const out = new Set();
    for (const m of cmd.matchAll(PATH_TOKEN)) { const f = m[1]; out.add(f.startsWith("/") || !dir ? f : `${dir.replace(/\/$/, "")}/${f}`); }
    return [...out];
  }
  return [];
}
export const READ_REPEAT_LIMIT = 2; // a file may be read twice unchanged; the third read is refused
/** The files a SCAFFOLD WRITTEN result wrote, as absolute paths: they are seeded as read once (the EDIT MAP in the result stands for the read). */
export function scaffoldSeedTargets(resultText) {
  const m = /^SCAFFOLD WRITTEN to (.+?) \((?:sidebar|topbar|phone) layout[^)]*\): (.+?) \+ design\//.exec(String(resultText || ""));
  if (!m) return [];
  const folder = m[1].replace(/\/$/, "");
  return m[2].split(",").map((x) => x.trim()).filter((x) => /\.(js|html|css|md|json)$/.test(x)).map((rel) => `${folder}/${rel}`);
}
export const READ_REFUSAL_LIMIT = 40; // 01-01: was 10 — a refused model that keeps re-wording reads should be refused, not stopped (the step budget bounds the run)
export const HARD_READ_CAP = 4; // an unchanged file is read at most this often per change cycle, compaction forgets included (01-01: 154 shell dumps of four scaffold files in 24 minutes)
/**
 * adb commands that only poke or read the emulator — tap/swipe/key input, screencap, uiautomator dump, getprop/dumpsys.
 * They change no files on disk, so running one again is a loop to catch, not a "change" that should reset the nudge
 * (2026-12-28: Morty tapped the same button for ~3h and the taps kept clearing the nudge counter so it never fired).
 * install / push / uninstall / am are deliberately NOT here — those really change the device state.
 */
const ADB_POKE = /^\s*(cd\s+[^&;|]+&&\s*)?adb(\s+-s\s+\S+)?\s+(exec-out\s+screencap|shell\s+(input|screencap|uiautomator\s+dump|getprop|dumpsys|wm\s+size))\b/;
export const NUDGE_LIMIT = 5;

/**
 * Blank out the parts of a tool result that change every round even when the step truly repeats, so the cycle
 * detector can see a loop. The one that mattered (2026-12-28, Morty looping ~3h tapping the emulator): run_android
 * returns a fresh screenshot token (`[[file:cf_<new id>|look-android-7.png]]`, the id and the counter new each call)
 * and a run duration (`12s`), so a byte-identical SCREEN still hashed unique every round and the loop ran free. Real
 * progress still shows through: the UI dump text, log tail and crash lines are left intact, so steps that actually
 * change stay distinct. Over-blanking only risks stopping a genuine long run a few steps early, which "keep going" resumes.
 */
export function stripVolatile(out) {
  return String(out ?? "")
    .replace(/\[\[file:cf_[0-9a-f]{24}\|[^\]]*\]\]/g, "[[file]]") // screenshot/APK token: new id + counter each call
    .replace(/look-(?:android|phone)-\d+\.png/g, "look.png") // incrementing screenshot name if it appears bare
    .replace(/\b\d+(?:\.\d+)?s\b/g, "Ns") // run/wait durations
    .replace(/\b[0-9a-f]{12,}\b/g, "<hex>") // request/session/temp ids and hashes
    .replace(/\b\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}\b/g, "<ts>"); // timestamps
}

export function createRepeatWatch(limit = SAME_STEP_LIMIT, longestCycle = LONGEST_CYCLE) {
  const keys = [];
  const runs = new Map(); // call key -> number of times it was run since the last change
  const reads = new Map(); // file/search key -> times read since the last change
  let changeSeq = 0;
  let nudges = 0;
  let readRefusals = 0;
  const seeded = new Map(); // file -> why it counts as read already (the scaffold's EDIT MAP)
  const totals = new Map(); // file -> reads since the last change, compaction or not (01-01: the cut-and-forget leak let one file be re-read 20+ times)
  const changes = (name, args) => {
    if (CHANGING_TOOLS.has(name)) return true;
    if (name === "run_shell") { const cmd = String(args?.command || ""); return ADB_POKE.test(cmd) ? false : !READ_ONLY_SHELL.test(cmd); }
    if (name === "git") return /^revert/.test(String(args?.action || ""));
    if (name === "dev_server") return args?.action === "start" || args?.action === "stop";
    return false;
  };
  return {
    /**
     * The nudge (Michael, 2026-12-22): called before a tool runs. The same call with the same arguments, run again
     * when nothing has changed since, is a check that can only give the same answer. The first re-run is allowed
     * (models like to confirm once); from the third identical run on, the tool is NOT run and this text goes back
     * instead. Any change on disk (a write, an edit, a non-read-only shell command ...) resets the counts.
     * Returns null when the call should simply run.
     */
    before(name, args) {
      if (changes(name, args)) { changeSeq += 1; runs.clear(); reads.clear(); totals.clear(); readRefusals = 0; seeded.clear(); return null; } // read refusals followed by real work were heeded: not a stuck model // workers(wait) again is normal, and counts as a change
      const key = `${changeSeq}|${name}|${JSON.stringify(args ?? {})}`;
      const n = (runs.get(key) || 0) + 1;
      runs.set(key, n);
      // the read rule (2026-12-29): the same unchanged files, read a third time in any wording, are not read again
      const targets = readTargets(name, args);
      // 01-01: ONE file at its limit is enough to refuse (a dump that mixes a fresh file with three re-reads is a re-read); the fresh ones may be read on their own
      const hot = targets.filter((t) => (reads.get(t) || 0) >= READ_REPEAT_LIMIT);
      if (hot.length) {
        readRefusals += 1;
        const rest = targets.filter((t) => !hot.includes(t)).map((t) => t.split("/").pop()).slice(0, 3);
        const others = rest.length ? ` (${rest.join(", ")} you may read on ${rest.length === 1 ? "its" : "their"} own, in a separate call)` : "";
        if (hot.every((t) => seeded.has(t))) return `Not run: ${hot.map((t) => t.split("/").pop()).join(", ")} ${hot.length === 1 ? "was" : "were"} written by scaffold_app in this message and ${hot.length === 1 ? "has" : "have"} not changed since; you have read ${hot.length === 1 ? "it" : "them"} once already, and the EDIT MAP in the SCAFFOLD WRITTEN result above has every place to adapt with its line number and exact text. Reading again gives nothing new${others}. Make the edits now with edit_file (old_text from the map), then run_tests.`;
        const names = hot.map((t) => (t.startsWith("search:") ? `the search for "${t.split(":")[2]}"` : t.startsWith("list:") ? `the listing of ${t.slice(5).split("/").filter(Boolean).pop()}` : t.split("/").pop())).slice(0, 4).join(", ");
        return `Not run: you have already read ${names} ${hot.length === 1 ? "twice" : "two or more times each"} since you last changed anything, and nothing in ${hot.length === 1 ? "it" : "them"} is different. The content is above in this conversation; use it. Make the edit you were going to make, run a different step, or write your answer. (Reading a file is only useful again after an edit.)${others}`;
      }
      if (n < 3) { for (const t of targets) { reads.set(t, (reads.get(t) || 0) + 1); totals.set(t, (totals.get(t) || 0) + 1); } return null; }
      nudges += 1;
      return "Not run: you have already run this exact step more than once in this message and nothing has changed since, so it can only give the same answer again. Stop checking. If the job is done, write your answer for Michael now, in plain words, with no more tool calls. If something still needs doing, do that different step instead.";
    },
    /** True once the nudge has had to fire NUDGE_LIMIT times: the model is not taking the hint, so the run wraps up. */
    tooManyNudges() { return nudges >= NUDGE_LIMIT || readRefusals >= READ_REFUSAL_LIMIT; },
    /** After a SCAFFOLD WRITTEN result: its files count as read once (the EDIT MAP stands for the read), so one real read is allowed and the next is refused with the map named. */
    seed(targets, why = "scaffold") { for (const t of targets) { reads.set(t, READ_REPEAT_LIMIT - 1); seeded.set(t, why); } },
    /** A read whose result left the conversation (compactOldSteps cut it): reading it again is useful again, so its count starts over. */
    forget(name, args) { for (const t of readTargets(name, args)) { if (seeded.has(t) || (totals.get(t) || 0) >= HARD_READ_CAP) continue; reads.set(t, READ_REPEAT_LIMIT - 1); } runs.delete(`${changeSeq}|${name}|${JSON.stringify(args ?? {})}`); }, // exactly one more read — never for a scaffold file (its map stands), and at most HARD_READ_CAP reads of one unchanged file in all
    nudgeCount() { return nudges; },
    readRefusalCount() { return readRefusals; },
    note(calls) {
      keys.push(JSON.stringify((calls || []).map((c) => [c.name, c.args, stripVolatile(c.out)])));
      if (keys.length > limit * longestCycle) keys.shift();
      for (let k = 1; k <= longestCycle; k += 1) {
        if (keys.length < k * limit) continue;
        const tail = keys.slice(-k * limit);
        if (tail.every((key, i) => key === tail[i % k])) return true;
      }
      return false;
    },
  };
}

/** Why the loop stopped, in the words the model and Michael are given. */
export function stopReason(why, rounds, detail = "") {
  if (why === "repeat") return `the same steps kept being run again with nothing changed in between`;
  if (why === "stopped") return `Michael pressed Stop`;
  if (why === "budget") return `this build has used its time or step budget`;
  if (why === "error") return `the model server stopped answering in the middle of the work, after ${rounds} tool step${rounds === 1 ? "" : "s"}${detail ? ` (${cutText(detail, 160)})` : ""}`;
  return `this message reached the limit of ${rounds} tool steps`;
}

/** The last instruction: answer now, with no tools. */
export function wrapUpInstruction(why, rounds) {
  return [
    `Stop using tools now: ${stopReason(why, rounds)}.`,
    "Do not call any tool. Write your final answer for Michael in plain words:",
    "1. what you finished (name the files or things that now exist),",
    "2. what is not done yet,",
    "3. anything that failed, with the real error,",
    why === "repeat" ? "4. why you think that step kept giving the same result, and what you would try instead." : why === "budget" ? "4. what it would take to finish (time, steps), so Michael can decide whether to extend the budget." : "4. the next step you would take.",
    'End by telling him he can say "keep going" and you will carry on from here.',
  ].join("\n");
}

/** One step as a short line for a person: the tool and the start of what it was given. */
export function describeStep(step) {
  const a = step?.args && typeof step.args === "object" ? step.args : {};
  const what = a.command ?? a.path ?? a.url ?? a.message ?? "";
  return `${step?.name || "tool"}${what ? `: ${cutText(String(what).replace(/\s+/g, " "), 90)}` : ""}`;
}

/** True when a "summary" is really the model trying to call a tool again in plain text. */
export function looksLikeAToolCall(text) {
  return /<tool_call>|<\|tool_call|"tool_calls"\s*:|^\s*\{\s*"name"\s*:\s*"[a-z_]+"\s*,\s*"arguments"/i.test(String(text || ""));
}

/**
 * Used when the last turn fails or says nothing, and for a model server error in the middle of the work. A plain
 * sentence and the last steps that really ran (from the loop's own record, not from the model). Never a bare stop line.
 */
export function fallbackStopText(why, rounds, steps = [], detail = "") {
  const lines = [`I stopped before finishing: ${stopReason(why, rounds, detail)}. The work I did up to this point is real and is still there, but I could not write my own summary of it.`];
  const recent = (steps || []).slice(-8).map(describeStep);
  if (recent.length) {
    lines.push("", `The last ${recent.length === 1 ? "step" : `${recent.length} steps`} I ran:`, ...recent.map((s) => `- ${s}`));
  }
  lines.push("", 'Say "keep going" and I will carry on from where I stopped.');
  return lines.join("\n");
}

export const KEEP_WHOLE_RESULTS = 30;
export const OLD_RESULT_CHARS = 800;
export const OLD_ARGUMENT_CHARS = 200;
const LEFT_OUT = "\n[the rest of this older tool result was left out to save room]\n</external_data>"; // 01-01: no longer says "run the step again" — that line was an invitation to re-read
export const EARLIER_STEPS_NOTE = "[Note from the chat system, not from Michael: earlier tool steps of this same message were left out to save room. They already ran; do not repeat them unless you need their result again. They were:";

const sizeOf = (m) => String(m?.content || "").length + (m?.tool_calls ? JSON.stringify(m.tool_calls).length : 0);

/** Shortens the long string values in one tool call's arguments, keeping valid JSON. Returns the characters saved. */
function shortenArguments(call, maxChars) {
  const raw = String(call?.function?.arguments || "");
  if (raw.length <= maxChars + 200) return 0;
  let args;
  try {
    args = JSON.parse(raw);
  } catch {
    args = null;
  }
  const out = {};
  if (args && typeof args === "object" && !Array.isArray(args)) {
    for (const [k, v] of Object.entries(args)) {
      out[k] = typeof v === "string" && v.length > maxChars ? `${cutText(v, maxChars)} [${v.length - maxChars} more characters left out to save room]` : v;
    }
  } else {
    out.note = "the arguments of this older step were left out to save room";
  }
  const next = JSON.stringify(out);
  if (next.length >= raw.length) return 0;
  call.function.arguments = next;
  return raw.length - next.length;
}

/**
 * Keeps a long tool run inside what the model can read. Changes `messages` in place and returns how many things
 * it shortened or left out this time. In order:
 *   1. tool results older than the newest `keepWhole` steps are cut to `shortLen` characters, with a note saying so;
 *   2. the arguments of those older steps' tool calls are cut the same way (a written file's content);
 *   3. with `maxTotalChars`: while the conversation is still longer than that, results and arguments are cut
 *      further, oldest first, and after that the oldest whole steps are replaced by one note that lists them.
 * The newest two steps are never touched: the model needs to see what it just did. Nothing but tool steps is touched.
 * `opts.onCut({ name, args })` is told about every tool call whose result was shortened or dropped: the read rule
 * (createRepeatWatch) forgets those reads, so a file whose content left the window may be read again instead of being
 * refused with "the content is above" (12-30: on the 3090's 60k window that refusal was false after a few steps,
 * and the model looped on reads it could neither see nor repeat).
 */
export function compactOldSteps(messages, opts = {}) {
  const tellCut = (step) => {
    if (typeof opts.onCut !== "function") return;
    for (const c of messages[step.at]?.tool_calls || []) {
      let args = {};
      try { args = JSON.parse(c?.function?.arguments || "{}"); } catch { /* name only */ }
      try { opts.onCut({ name: c?.function?.name, args }); } catch { /* a listener must not break the chat */ }
    }
  };
  const keepWhole = Math.max(2, opts.keepWhole ?? KEEP_WHOLE_RESULTS);
  const shortLen = opts.shortLen ?? OLD_RESULT_CHARS;
  const argLen = opts.argLen ?? OLD_ARGUMENT_CHARS;
  let changed = 0;

  // one step = an assistant message with tool_calls and the tool messages that answer it
  const steps = () => {
    const list = [];
    messages.forEach((m, i) => {
      if (m?.role === "assistant" && Array.isArray(m.tool_calls) && m.tool_calls.length) list.push({ at: i, results: [] });
      else if (m?.role === "tool" && list.length) list.at(-1).results.push(i);
    });
    return list;
  };
  const shortenResult = (i) => {
    const text = String(messages[i].content || "");
    if (text.length <= shortLen + LEFT_OUT.length) return 0;
    messages[i].content = `${cutText(text, shortLen)}${LEFT_OUT}`;
    changed += 1;
    return text.length - messages[i].content.length;
  };
  const shortenStep = (step) => {
    let saved = 0;
    for (const i of step.results) saved += shortenResult(i);
    if (saved > 0) tellCut(step);
    for (const c of messages[step.at].tool_calls) {
      const s = shortenArguments(c, argLen);
      if (s) changed += 1;
      saved += s;
    }
    return saved;
  };

  let all = steps();
  for (const step of all.slice(0, Math.max(0, all.length - keepWhole))) shortenStep(step);
  if (!opts.maxTotalChars) return changed;

  let total = messages.reduce((n, m) => n + sizeOf(m), 0);
  for (const step of all.slice(0, Math.max(0, all.length - 2))) {
    if (total <= opts.maxTotalChars) return changed;
    total -= shortenStep(step);
  }
  // still too long: the oldest whole steps become one note
  while (total > opts.maxTotalChars) {
    all = steps();
    if (all.length <= 2) break;
    const step = all[0];
    const lines = messages[step.at].tool_calls.map((c) => {
      let args = {};
      try {
        args = JSON.parse(c?.function?.arguments || "{}");
      } catch {
        /* keep the name only */
      }
      return `- ${describeStep({ name: c?.function?.name, args })}`;
    });
    const noteAt = messages.findIndex((m) => m?.role === "user" && String(m.content || "").startsWith(EARLIER_STEPS_NOTE));
    tellCut(step);
    const span = [step.at, ...step.results];
    const removed = span.reduce((n, i) => n + sizeOf(messages[i]), 0);
    if (noteAt >= 0) {
      const before = messages[noteAt].content.length;
      const body = messages[noteAt].content.slice(EARLIER_STEPS_NOTE.length).replace(/\]$/, "").split("\n").filter(Boolean);
      const kept = [...body, ...lines].slice(-40); // the note itself stays short: the newest 40 lines
      messages[noteAt].content = `${EARLIER_STEPS_NOTE}\n${kept.join("\n")}\n]`;
      total += messages[noteAt].content.length - before;
      for (const i of span.reverse()) messages.splice(i, 1);
    } else {
      const note = { role: "user", content: `${EARLIER_STEPS_NOTE}\n${lines.join("\n")}\n]` };
      for (const i of span.slice(1).reverse()) messages.splice(i, 1);
      messages.splice(step.at, 1, note);
      total += note.content.length;
    }
    total -= removed;
    changed += 1;
  }
  return changed;
}
