import assert from "node:assert/strict";
import test from "node:test";
import { errorScore, render, total, TARGET, WEIGHTS, weakest, type Area } from "./score";

const area = (id: string, score: number): Area => ({ id, name: id, weight: WEIGHTS[id]!, score, line: "x", details: ["d"] });

test("weights add up to 100 and the total is the weighted average", () => {
  assert.equal(Object.values(WEIGHTS).reduce((a, b) => a + b, 0), 100);
  assert.equal(total(Object.keys(WEIGHTS).map((k) => area(k, 1))), 100);
  assert.equal(total(Object.keys(WEIGHTS).map((k) => area(k, 0))), 0);
  assert.equal(total([area("guards", 1), area("breaks", 0), area("drills", 0), area("suite", 0), area("security", 0), area("errors", 0)]), 25);
});

test("the weakest area is the one with the most points to gain, not just the lowest percent", () => {
  const w = weakest([area("guards", 0.1), area("errors", 0), area("suite", 0.9)]);
  assert.equal(w.id, "guards", "0.9 x 25 beats 1.0 x 10");
});

test("error score: at the baseline 0%, at a quarter of it 100%, between is a straight line, never outside 0..100", () => {
  assert.equal(errorScore(16, 16), 0);
  assert.equal(errorScore(4, 16), 1);
  assert.equal(errorScore(0, 16), 1);
  assert.equal(errorScore(10, 16), 0.5);
  assert.equal(errorScore(40, 16), 0);
  assert.equal(errorScore(0, 0), 1);
});

test("the CORE HEALTH page names the weakest area, the target and the weights", () => {
  const md = render({ at: "2026-10-18T17:00:00Z", areas: Object.keys(WEIGHTS).map((k) => area(k, k === "guards" ? 0.1 : 0.5)), baseline: null });
  assert.match(md, new RegExp(`target ${TARGET}%`));
  assert.match(md, /Weakest \(most points to gain\): guards\./);
  assert.match(md, /Weights: guards 25, breaks 20, drills 15, suite 15, security 15, errors 10/);
});
