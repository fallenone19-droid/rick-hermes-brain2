/**
 * The read rule in the chat tool loop (lib/chat-tool-rounds.js, 2026-12-29): compound read-only shell lines are
 * reads, not changes; the same unchanged file read a third time in any wording is refused; an edit resets it;
 * paging a big file, searching for new things and real changes are never refused.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { READ_REFUSAL_LIMIT, createRepeatWatch, isReadOnlyShell, readTargets } from "../lib/chat-tool-rounds.js";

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
  // a file not yet read twice still goes through, even beside an over-read one
  assert.equal(w.before("run_shell", { command: `cd ${P} && cat app.js styles.css` }), null, "styles.css was read once: the call runs");
  assert.equal(w.before("run_shell", { command: `cd ${P} && cat styles.css` }), null);
  assert.match(w.before("run_shell", { command: `cd ${P} && sed -n '1,20p' styles.css` }), /already read styles\.css twice/);
  assert.equal(w.readRefusalCount(), 3);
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
