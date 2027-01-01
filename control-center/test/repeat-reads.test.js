/**
 * The read rule in the chat tool loop (lib/chat-tool-rounds.js, 2026-12-29): compound read-only shell lines are
 * reads, not changes; the same unchanged file read a third time in any wording is refused; an edit resets it;
 * paging a big file, searching for new things and real changes are never refused.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { READ_REFUSAL_LIMIT, compactOldSteps, createRepeatWatch, isReadOnlyShell, readTargets } from "../lib/chat-tool-rounds.js";

const P = "/home/omni/morty-center/data/job-repos/customer-management-application";

test("isReadOnlyShell: compound read lines are reads; writes, sed -i, redirects and substitutions are changes", () => {
  for (const c of [
    `cd ${P} && cp -r concepts/a/* . && rm -rf concepts/a && ls -la`,
    `cd ${P} && sed -i 's/LastContact/Last contact/g' index.html && grep -n 'Last contact' index.html`,
    `cd ${P} && cat app.js > app.bak`,
    `echo hi >> notes.txt`,
    `cd ${P} && npm test`,
    `node app.js`,
    `cat $(ls *.js)`,
    `cd ${P} && mkdir -p x && ls`,
    "",
  ]) assert.equal(isReadOnlyShell(c), false, c);
  for (const c of [
    `cd ${P} && sed -n '120,400p' app.js; echo ===INDEX===; cat index.html; echo ===STYLES===; cat styles.css`,
    `cd ${P} && wc -l app.js index.html styles.css app.test.js && head -n 200 app.js`,
    `cd ${P} && git status --short | head -50; echo ===; cat styles.css`,
    `cd ${P} && grep -n "pill\\|statusPill" index.html app.js styles.css | head -80`,
    `cd ${P} && ls -R concepts design | head -60; cat design/tokens.css 2>/dev/null | head -30`,
    `ls -la`,
    `cd ${P} && grep -n -A6 "^\\.pill" design/components.css | head -40`,
    `cat package.json 2>&1`,
  ]) assert.equal(isReadOnlyShell(c), true, c);
});

test("readTargets: the files a read touches, resolved against a leading cd; searches and listings keyed too", () => {
  assert.deepEqual(readTargets("read_file", { path: `${P}/app.js` }), [`${P}/app.js`]);
  assert.deepEqual(readTargets("run_shell", { command: `cd ${P} && sed -n '1,100p' app.js; echo ===; cat index.html` }).sort(), [`${P}/app.js`, `${P}/index.html`]);
  assert.deepEqual(readTargets("run_shell", { command: `cat /etc/hostname.txt` }), ["/etc/hostname.txt"]);
  assert.deepEqual(readTargets("run_shell", { command: `cd ${P} && ls -la` }), [], "a listing with no file is not a file read");
  assert.deepEqual(readTargets("run_shell", { command: `cd ${P} && npm test` }), [], "a change has no read targets");
  assert.deepEqual(readTargets("search_code", { pattern: "pill", folder: P }), [`search:${P}:pill:`]);
  assert.deepEqual(readTargets("list_files", { folder: P }), [`list:${P}`]);
  assert.deepEqual(readTargets("write_file", { path: `${P}/app.js` }), []);
});

test("the live CustomerHub read loop is now refused on the third read of the same files, in any wording", () => {
  const w = createRepeatWatch();
  assert.equal(w.before("run_shell", { command: `cd ${P} && wc -l app.js index.html && head -n 200 app.js` }), null);
  assert.equal(w.before("run_shell", { command: `cd ${P} && sed -n '200,400p' app.js; echo ===INDEX===; cat index.html` }), null);
  const refused = w.before("run_shell", { command: `cd ${P} && cat app.js` });
  assert.match(refused, /^Not run: you have already read app\.js twice/);
  assert.match(w.before("read_file", { path: `${P}/app.js` }), /already read app\.js twice/);
  // 01-01: an over-read file beside a fresh one is refused too (the leak of the 01-01 run: 154 mixed dumps); the fresh one may be read alone
  assert.match(w.before("run_shell", { command: `cd ${P} && cat app.js styles.css` }), /already read app\.js twice.*\(styles\.css you may read on its own, in a separate call\)/);
  assert.equal(w.before("run_shell", { command: `cd ${P} && cat styles.css` }), null);
  assert.equal(w.before("run_shell", { command: `cd ${P} && cat styles.css` }), null);
  assert.match(w.before("run_shell", { command: `cd ${P} && sed -n '1,20p' styles.css` }), /already read styles\.css twice/);
  assert.equal(w.readRefusalCount(), 4);
  // an edit resets everything
  assert.equal(w.before("run_shell", { command: `cd ${P} && sed -i 's/a/b/' index.html && grep -n b index.html` }), null);
  assert.equal(w.before("read_file", { path: `${P}/app.js` }), null, "after a change the file may be read again");
  assert.equal(w.before("edit_file", { path: `${P}/app.js`, find: "a", replace: "b" }), null);
  assert.equal(w.before("read_file", { path: `${P}/app.js` }), null);
  assert.equal(w.before("read_file", { path: `${P}/app.js` }), null);
  assert.match(w.before("read_file", { path: `${P}/app.js` }), /already read app\.js twice/);
});

test("not refused: different searches, listings of different folders, non-read calls, and reads after workers", () => {
  const w = createRepeatWatch();
  for (const pat of ["pill", "statusPill", "VALUE"]) assert.equal(w.before("search_code", { pattern: pat, folder: P }), null);
  assert.equal(w.before("search_code", { pattern: "pill", folder: P }), null, "second identical search is allowed");
  assert.match(w.before("search_code", { pattern: "pill", folder: P }), /already read the search for "pill" twice/);
  assert.equal(w.before("list_files", { folder: P }), null);
  assert.equal(w.before("list_files", { folder: `${P}/concepts` }), null);
  assert.equal(w.before("look_at_page", { target: P }), null);
  assert.equal(w.before("look_at_page", { target: P }), null);
  assert.equal(w.before("run_tests", { folder: P }), null);
  assert.equal(w.before("run_tests", { folder: P }), null);
  assert.match(w.before("run_tests", { folder: P }), /^Not run: you have already run this exact step/, "the old exact-repeat nudge still fires");
});

test("ten read refusals with no change between them wrap the run up, like five nudges; an edit in between resets the count", () => {
  const w = createRepeatWatch();
  w.before("read_file", { path: `${P}/a.js` });
  w.before("read_file", { path: `${P}/a.js` });
  for (let i = 0; i < READ_REFUSAL_LIMIT - 1; i += 1) { assert.match(w.before("run_shell", { command: `cd ${P} && sed -n '${i + 1},${i + 50}p' a.js` }), /already read a\.js/); assert.equal(w.tooManyNudges(), false); }
  assert.equal(w.readRefusalCount(), READ_REFUSAL_LIMIT - 1);
  assert.equal(w.before("edit_file", { path: `${P}/a.js`, find: "a", replace: "b" }), null);
  assert.equal(w.readRefusalCount(), 0, "the model heeded the refusals and made a change: not stuck");
  w.before("read_file", { path: `${P}/a.js` }); w.before("read_file", { path: `${P}/a.js` });
  for (let i = 0; i < READ_REFUSAL_LIMIT; i += 1) w.before("run_shell", { command: `cd ${P} && sed -n '${i + 1},${i + 50}p' a.js` });
  assert.equal(w.tooManyNudges(), true);
});

test("a read the compaction cut out of the window may be read again: compactOldSteps reports the cut calls, forget() starts their count over", () => {
  const w = createRepeatWatch();
  const read = { path: "/p/app.js" };
  assert.equal(w.before("read_file", read), null);
  assert.equal(w.before("read_file", read), null);
  assert.match(w.before("read_file", read), /^Not run: you have already read app.js twice/);
  w.forget("read_file", read);
  assert.equal(w.before("read_file", read), null, "the content left the window: one more read is useful");
  assert.match(w.before("read_file", read), /^Not run/, "and then the rule holds again");
  // the compaction names what it cut: a shortened old result and a dropped whole step, never the newest two steps
  const call = (id, name, args) => ({ role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] });
  const result = (id, text) => ({ role: "tool", tool_call_id: id, content: text });
  const big = "x".repeat(5000);
  const messages = [
    { role: "user", content: "build" },
    call("1", "read_file", { path: "/p/app.js" }), result("1", big),
    call("2", "read_file", { path: "/p/index.html" }), result("2", big),
    call("3", "run_tests", { folder: "/p" }), result("3", "TESTS PASSED"),
    call("4", "look_at_page", { target: "/p" }), result("4", "LOOKED AT /p"),
  ];
  const cut = [];
  compactOldSteps(messages, { keepWhole: 2, shortLen: 100, maxTotalChars: 6000, onCut: (c) => cut.push(`${c.name}:${c.args.path || c.args.folder || c.args.target}`) });
  assert.ok(cut.includes("read_file:/p/app.js"), JSON.stringify(cut));
  assert.ok(cut.includes("read_file:/p/index.html"), JSON.stringify(cut));
  assert.ok(!cut.some((c) => /look_at_page/.test(c)), "the newest steps are never cut");
  // wired together: the watch forgets exactly those reads
  const w2 = createRepeatWatch();
  for (let i = 0; i < 2; i++) { w2.before("read_file", { path: "/p/app.js" }); w2.before("read_file", { path: "/p/index.html" }); w2.before("read_file", { path: "/p/styles.css" }); }
  const messages2 = [
    { role: "user", content: "build" },
    call("1", "read_file", { path: "/p/app.js" }), result("1", big),
    call("2", "read_file", { path: "/p/styles.css" }), result("2", "tiny"),
    call("3", "run_tests", { folder: "/p" }), result("3", "TESTS PASSED"),
    call("4", "look_at_page", { target: "/p" }), result("4", "LOOKED AT /p"),
  ];
  compactOldSteps(messages2, { keepWhole: 2, shortLen: 100, onCut: (c) => w2.forget(c.name, c.args) });
  assert.equal(w2.before("read_file", { path: "/p/app.js" }), null, "cut: readable again");
  assert.match(w2.before("read_file", { path: "/p/index.html" }), /^Not run/, "never in these messages, so never cut: still refused");
  assert.match(w2.before("read_file", { path: "/p/styles.css" }), /^Not run/, "a tiny result is not shortened, so nothing was lost: still refused");
});

test("01-01 scaffold seed: the files SCAFFOLD WRITTEN names count as read once; the second read is refused naming the EDIT MAP; a change clears it", async () => {
  const { createRepeatWatch, scaffoldSeedTargets } = await import("../lib/chat-tool-rounds.js");
  const out = "SCAFFOLD WRITTEN to /w/job-repos/crm (sidebar layout, static): index.html, styles.css, app.js, app.test.js, package.json, README.md + design/ (calm · light · comfortable · hue 210).\nEDIT MAP — …";
  assert.deepEqual(scaffoldSeedTargets(out), ["/w/job-repos/crm/index.html", "/w/job-repos/crm/styles.css", "/w/job-repos/crm/app.js", "/w/job-repos/crm/app.test.js", "/w/job-repos/crm/package.json", "/w/job-repos/crm/README.md"]);
  assert.deepEqual(scaffoldSeedTargets("SCAFFOLD WRITTEN to /w/api (topbar layout, with API): public/index.html, public/app.js, server.js, README.md + design/ (x)"), ["/w/api/public/index.html", "/w/api/public/app.js", "/w/api/server.js", "/w/api/README.md"]);
  assert.deepEqual(scaffoldSeedTargets("error: folder is required"), []);
  const w = createRepeatWatch();
  w.seed(scaffoldSeedTargets(out));
  assert.equal(w.before("read_file", { path: "/w/job-repos/crm/app.js" }), null, "one real read is allowed");
  assert.match(w.before("run_shell", { command: "cd /w/job-repos/crm && sed -n '1,120p' app.js" }), /^Not run: app\.js was written by scaffold_app in this message and has not changed since; you have read it once already, and the EDIT MAP in the SCAFFOLD WRITTEN result above has every place to adapt/);
  assert.equal(w.before("read_file", { path: "/w/job-repos/crm/notes.txt" }), null, "a file the scaffold did not write is not seeded");
  assert.equal(w.before("edit_file", { path: "/w/job-repos/crm/app.js", old_text: "a", new_text: "b" }), null);
  assert.equal(w.before("read_file", { path: "/w/job-repos/crm/app.js" }), null, "after a change the file may be read again");
  assert.equal(w.before("read_file", { path: "/w/job-repos/crm/app.js" }), null);
  assert.match(w.before("read_file", { path: "/w/job-repos/crm/app.js" }), /^Not run: you have already read app\.js twice/, "the ordinary read rule after that, not the scaffold text");
});

test("01-01 read-rule leak closed: one hot file refuses a mixed dump (the fresh ones may be read alone); compaction forgets stop at HARD_READ_CAP; scaffold files are never forgotten", async () => {
  const { createRepeatWatch, scaffoldSeedTargets, HARD_READ_CAP } = await import("../lib/chat-tool-rounds.js");
  const w = createRepeatWatch();
  assert.equal(w.before("read_file", { path: "/p/app.js" }), null);
  assert.equal(w.before("read_file", { path: "/p/app.js" }), null);
  const mixed = w.before("run_shell", { command: "cd /p && wc -l app.js; sed -n '80,200p' app.js; ls -la; cat package.json 2>/dev/null" });
  assert.match(mixed, /^Not run: you have already read app\.js twice since you last changed anything/);
  assert.match(mixed, /\(package\.json you may read on its own, in a separate call\)/);
  assert.equal(w.before("read_file", { path: "/p/package.json" }), null, "the fresh file alone is fine");
  // compaction: the first cut gives one more read; after HARD_READ_CAP reads in all, no more
  const w2 = createRepeatWatch();
  const read = { path: "/p/app.js" };
  for (let i = 0; i < HARD_READ_CAP; i++) { if (w2.before("read_file", read) !== null) { w2.forget("read_file", read); assert.equal(w2.before("read_file", read), null, `read ${i + 1} after a cut`); } }
  w2.forget("read_file", read);
  assert.match(w2.before("read_file", read), /^Not run: you have already read app\.js twice/, `after ${HARD_READ_CAP} reads a cut no longer reopens the file`);
  assert.equal(w2.before("edit_file", { path: "/p/app.js", old_text: "a", new_text: "b" }), null);
  assert.equal(w2.before("read_file", read), null, "a change resets everything");
  // scaffold files: the cut does not reopen them
  const w3 = createRepeatWatch();
  w3.seed(scaffoldSeedTargets("SCAFFOLD WRITTEN to /w/crm (sidebar layout, static): index.html, app.js, app.test.js + design/ (x)"));
  assert.equal(w3.before("read_file", { path: "/w/crm/app.js" }), null);
  w3.forget("read_file", { path: "/w/crm/app.js" });
  assert.match(w3.before("read_file", { path: "/w/crm/app.js" }), /written by scaffold_app in this message/);
  assert.match(w3.before("run_shell", { command: "cd /w/crm && sed -n '1,80p' app.js; cat index.html" }), /^Not run: app\.js was written by scaffold_app.*\(index\.html you may read on its own/);
});

test("01-01 python/node one-liners that only read are reads (counted, refused like cat); ones that write are changes", async () => {
  const { isReadOnlyShell, readTargets, createRepeatWatch } = await import("../lib/chat-tool-rounds.js");
  const py = `python3 -c "\nimport pathlib\np=pathlib.Path('/p/app.js')\nt=p.read_text()\nprint(t[:4000])\n"`;
  assert.equal(isReadOnlyShell(py), true);
  assert.deepEqual(readTargets("run_shell", { command: py }), ["/p/app.js"]);
  assert.equal(isReadOnlyShell(`node -e "console.log(require('fs').readFileSync('/p/app.js','utf8').slice(0,2000))"`), true);
  assert.equal(isReadOnlyShell(`python3 -c "open('/p/app.js','w').write('x')"`), false);
  assert.equal(isReadOnlyShell(`python3 -c "import pathlib; pathlib.Path('/p/app.js').write_text('x')"`), false);
  assert.equal(isReadOnlyShell(`node -e "require('fs').writeFileSync('/p/a.js','x')"`), false);
  const w = createRepeatWatch();
  assert.equal(w.before("read_file", { path: "/p/app.js" }), null);
  assert.equal(w.before("read_file", { path: "/p/app.js" }), null);
  assert.match(w.before("run_shell", { command: py }), /^Not run: you have already read app\.js twice/, "the python dump does not reset the rule and is refused like cat");
});
