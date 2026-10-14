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
