import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { packForTask, type PackIndex } from "./packs";
import { parseRubricLines } from "./rubric-lines";

// Rick Skills Program (Michael, 2026-10-21): a pack for each of the six areas, each with MUST and A lines, a gold and a bad example, and its reference library.
const root = path.resolve(__dirname, "..", "..", "..");
const index = JSON.parse(fs.readFileSync(path.join(root, "skills", "index.json"), "utf8")) as PackIndex & { types: Record<string, { files?: string[]; examples?: string[]; relatedNotes?: string[] }> };
const PACKS: Array<{ type: string; reference: string }> = [
  { type: "code-feature", reference: "coding" },
  { type: "website-build", reference: "websites" },
  { type: "app-build", reference: "apps" },
  { type: "book-create", reference: "books" },
  { type: "book-edit", reference: "books" },
  { type: "video-edit", reference: "video" },
  { type: "game-godot", reference: "games" },
];

test("each program pack has its files, its examples, its reference library, enough MUST and A lines, and says the standing rules", () => {
  for (const { type, reference } of PACKS) {
    const meta = index.types[type];
    assert.ok(meta, `${type} is in the index`);
    for (const f of [...(meta.files ?? []), ...(meta.examples ?? [])]) assert.ok(fs.existsSync(path.join(root, f)), `${type}: ${f} exists`);
    const refFile = `RickVault/07 Knowledge/References/${reference}.md`;
    assert.ok(fs.existsSync(path.join(root, refFile)), `${type}: ${refFile} exists`);
    assert.ok((meta.relatedNotes ?? []).includes(refFile), `${type}: the index points at its reference library`);
    const skill = fs.readFileSync(path.join(root, "skills", type, "SKILL.md"), "utf8");
    assert.match(skill, /## Steps that produce an A/);
    assert.match(skill, /No pack, no job/);
    assert.match(skill, new RegExp(`References/${reference}\\.md`), `${type}: the pack tells the worker to read its library`);
    const lines = parseRubricLines(fs.readFileSync(path.join(root, "skills", type, "RUBRIC.md"), "utf8"));
    assert.ok(lines.filter((l) => l.level === "MUST").length >= 6, `${type}: at least 6 MUST lines`);
    assert.ok(lines.filter((l) => l.level === "A").length >= 2, `${type}: at least 2 A lines`);
    assert.equal(new Set(lines.map((l) => l.id)).size, lines.length, `${type}: rubric line numbers are unique`);
    for (const l of lines) assert.ok(l.text.length > 20, `${type}: ${l.id} is a real line`);
  }
});

test("a task for each area finds exactly its own pack, by name and by words", () => {
  const find = (roadmap_item: string, title: string) => packForTask({ roadmap_item, title }, index)?.type;
  assert.equal(find("skills-app-build-1", "x"), "app-build");
  assert.equal(find("rick-x", "Build an Android app and test it on the emulator with Maestro"), "app-build");
  assert.equal(find("skills-book-create-1", "x"), "book-create");
  assert.equal(find("rick-x", "Lay out the KDP interior as a print PDF with Typst"), "book-create");
  assert.equal(find("rick-x", "Copyedit and proofread the manuscript against the style sheet"), "book-edit");
  assert.equal(find("rick-x", "Edit the video: captions and a thumbnail for the YouTube Short"), "video-edit");
  assert.equal(find("rick-x", "Make a Godot platformer with a play-test bot"), "game-godot");
  assert.equal(find("skills-game-godot-ladder-1", "x"), "game-godot");
  assert.equal(find("income-websites", "x"), "website-build");
});

test("the licence and safety rules the program set are written into the packs that need them", () => {
  const text = (t: string) => fs.readFileSync(path.join(root, "skills", t, "SKILL.md"), "utf8") + fs.readFileSync(path.join(root, "skills", t, "RUBRIC.md"), "utf8");
  assert.match(text("video-edit"), /PERSONAL USE ONLY/);
  assert.match(text("video-edit"), /Rick Studio and FFmpeg/);
  assert.match(text("book-create"), /AI-written text and images are allowed only with the disclosure/);
  assert.match(text("game-godot"), /Kenney/);
  assert.match(text("app-build"), /Maestro/);
  for (const t of ["app-build", "book-create", "book-edit", "video-edit", "game-godot"]) assert.match(text(t), /nothing is (uploaded|published|sent)|Nothing publishes/i, `${t} stays draft-only`);
});
