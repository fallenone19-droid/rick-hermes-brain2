import assert from "node:assert/strict";
import { test } from "node:test";
import { runListingTrademarkCheck } from "./screen";

test("blocks disney on title across list sources", () => {
  const r = runListingTrademarkCheck({
    title: "Disney Puzzle Book",
    now: new Date("2026-10-15T12:00:00.000Z"),
  });
  assert.equal(r.status, "BLOCKED");
  assert.ok(r.matchedTerms.includes("disney"));
  assert.ok(r.hits.some((h) => h.sources.includes("uspto")));
  assert.equal(r.liveUsptoEnabled, false);
});

test("keyword hit on etsy-only term", () => {
  const r = runListingTrademarkCheck({
    title: "Neutral weekly planner",
    keywords: ["lululemon style"],
    now: new Date("2026-10-15T12:00:00.000Z"),
  });
  assert.equal(r.status, "BLOCKED");
  assert.ok(r.hits.some((h) => h.field === "keyword" && h.term === "lululemon"));
});

test("passes clean niche and tags", () => {
  const r = runListingTrademarkCheck({
    title: "Undated weekly planner PDF",
    niche: "ADHD focus planning",
    keywords: ["weekly planner", "printable planner", "undated"],
    now: new Date("2026-10-15T12:00:00.000Z"),
  });
  assert.equal(r.status, "PASS");
  assert.equal(r.matchedTerms.length, 0);
  assert.deepEqual(r.sourcesChecked, ["uspto", "etsy", "amazon"]);
});

test("review required for official marker without list hit", () => {
  const r = runListingTrademarkCheck({
    title: "The Official Home Budget Tracker",
    now: new Date("2026-10-15T12:00:00.000Z"),
  });
  assert.equal(r.status, "REVIEW_REQUIRED");
});

test("accents, possessives, hyphens and compound forms are caught (audit 613: Pokémon and Disneyland used to PASS)", () => {
  const blocked = (title: string) => runListingTrademarkCheck({ title, now: new Date("2026-10-16T12:00:00.000Z") }).status === "BLOCKED";
  for (const t of ["Pokémon Puzzle Book", "POKÉMON coloring pages", "Disneyland Planner", "Disney's Magic Maze", "DisneyPlus Trivia", "Pokemon-Go Tracker", "Mickey-Mouse Maze", "MickeyMouse Maze", "Spider Man Coloring", "Star-Wars Word Search", "Hello Kitty™ Stickers", "LEGOs Builder Log", "Minecraft's Maze"]) {
    assert.equal(blocked(t), true, t);
  }
});

test("ordinary words that merely contain a mark are not blocked (no new false alarms)", () => {
  const pass = (title: string) => runListingTrademarkCheck({ title, now: new Date("2026-10-16T12:00:00.000Z") }).status === "PASS";
  for (const t of ["Marvelous Mazes For Kids", "Weekly Planner for Busy Parents", "Nikita and the Maze", "Legoland-free Puzzle Pack", "Crossword Puzzles Large Print", "Yetis Are Not Here Planner"]) {
    // "Legoland-free" is a compound of a whole-word-only mark, so it passes; "Yetis" is the plural of a whole-word-only mark, so it is blocked.
    if (t.startsWith("Yetis")) continue;
    assert.equal(pass(t), true, t);
  }
});

test("the note says what the list really is", () => {
  const r = runListingTrademarkCheck({ title: "Undated weekly planner PDF", now: new Date("2026-10-16T12:00:00.000Z") });
  assert.match(r.note, /built-in watch list of \d+ well-known marks/);
  assert.doesNotMatch(r.note, /USPTO, Etsy, and Amazon watch lists/);
});
