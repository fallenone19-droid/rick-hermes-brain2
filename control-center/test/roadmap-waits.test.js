import test from "node:test";
import assert from "node:assert/strict";

test("an entry can name items it must wait for, and an amend names the item to hold back", async () => {
  const { addInboxEntry, readInbox, roadmapMarkdown, buildRoadmapList } = await import("../lib/roadmap-order.js");
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rm-wait-"));
  const env = { ...process.env, RICK_ROADMAP_INBOX_FILE: path.join(dir, "inbox.json") };
  const a = addInboxEntry({ title: "Pilot", description: "x", position: "bottom", dependsOn: "local-cs-core, editor-core ,," }, env);
  assert.equal(a.ok, true);
  assert.deepEqual(a.entry.depends_on, ["local-cs-core", "editor-core"]);
  const b = addInboxEntry({ title: "Hold clipping", position: "bottom", amends: "income-clipping", dependsOn: ["income-editor-core"] }, env);
  assert.equal(b.ok, true);
  assert.equal(b.entry.amends, "income-clipping");
  assert.equal(addInboxEntry({ title: "No waits", amends: "x" }, env).ok, false);
  assert.equal(addInboxEntry({ title: "Secret", dependsOn: ["the API_KEY"] }, env).ok, false);
  assert.equal(readInbox(env).length, 2);
  const md = roadmapMarkdown(buildRoadmapList({ tasks: [], jobs: [], gates: [], inbox: readInbox(env) }));
  assert.match(md, /waits for local-cs-core, editor-core/);
  assert.match(md, /makes income-clipping wait for income-editor-core/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("Roadmaps 2 and 3 are listed as locked, in the page and in ROADMAP.md, and are never queue rows", async () => {
  const { LOCKED_ROADMAPS, buildRoadmapList, roadmapMarkdown } = await import("../lib/roadmap-order.js");
  const { renderRoadmapListBody } = await import("../lib/roadmap-list.js");
  assert.equal(LOCKED_ROADMAPS.length, 2);
  const list = buildRoadmapList({ tasks: [], jobs: [], gates: [], inbox: [] });
  const md = roadmapMarkdown(list);
  assert.match(md, /## Locked for later/);
  assert.match(md, /Roadmap 2: Commercial and enterprise expansion/);
  assert.match(md, /Roadmap 3: Future \(hardware fund, 192 GB machine\)/);
  assert.equal(list.rows.length, 0);
  const html = renderRoadmapListBody({ list, csrf: "x" });
  assert.match(html, /data-roadmap-section="locked"/);
  assert.match(html, /Roadmap 3/);
});

test("every number on the Roadmap page and in ROADMAP.md is used exactly once, even when tasks change state", async () => {
  const { buildRoadmapList, roadmapMarkdown } = await import("../lib/roadmap-order.js");
  const { renderRoadmapListBody } = await import("../lib/roadmap-list.js");
  const mk = (i, state, priority) => ({ task_id: `rt_${i}`, roadmap_item: `item-${i}`, title: `Item ${i}`, state, priority });
  const tasks = [mk(1, "READY", 10), mk(2, "BLOCKED_DEPENDENCY", 11), mk(3, "READY", 12), mk(4, "WAITING_HUMAN_FOREGROUND", 13), mk(5, "RUNNING", 14), mk(6, "BLOCKED_DEPENDENCY", 5), mk(7, "READY", 6), mk(8, "ESCALATED", 99)];
  const list = buildRoadmapList({ tasks, jobs: [], gates: [], inbox: [] });
  const nums = list.rows.map((r) => r.n);
  assert.deepEqual(nums, nums.map((_, i) => i + 1));
  const md = roadmapMarkdown(list);
  const mdNums = [...md.matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]));
  assert.equal(new Set(mdNums).size, mdNums.length);
  const html = renderRoadmapListBody({ list, csrf: "x" });
  const htmlNums = [...html.matchAll(/class="rm-n">(\d+)</g)].map((m) => Number(m[1]));
  assert.equal(new Set(htmlNums).size, htmlNums.length);
  assert.match(html, /refer to an item by its name/);
});
