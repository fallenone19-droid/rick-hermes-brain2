/**
 * Known-good and known-bad outputs, used ONLY to prove the graders in real-tasks.ts can tell them apart
 * (graderSelfTest in model-run.ts and the unit tests). They are never shown to a model and never produce a
 * model's score. If a grader cannot fail the bad output or cannot pass the good one, the whole eval run is
 * reported as broken instead of as a score.
 */
import { LISTING_FACTS } from "./real-tasks";

export type CalibrationPair = { taskId: string; good: string; bad: string };

void LISTING_FACTS;

export const CALIBRATION: CalibrationPair[] = [
  {
    taskId: "code-slugify",
    good: "```js\nfunction slugify(t){return t.toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');}\n```",
    bad: "```js\nfunction slugify(t){return t.toLowerCase().replace(/ /g,'-');}\n```",
  },
  {
    taskId: "code-dedupe",
    good: "```js\nfunction dedupeBy(items,keyFn){const seen=new Set();const out=[];for(const it of items){const k=keyFn(it);if(!seen.has(k)){seen.add(k);out.push(it);}}return out;}\n```",
    bad: "```js\nfunction dedupeBy(items,keyFn){return items;}\n```",
  },
  {
    taskId: "books-outline",
    good: `Title: Why the gate binds to one exact commit
Target: 2200 words
1. Michael approves a change once, and only that exact commit.
2. Rick checks the commit hash again just before merging.
3. A stale approval is refused and the change is re-sent.
4. The merger lands the change only when the gate is approved.
5. A log line records who approved which commit and when.`,
    bad: "Chapter outline. Goal Constraints Done when. Target 10 words. 1. Gate\n2. Gate\n3. Gate",
  },
  {
    taskId: "listing-planner",
    good: JSON.stringify({
      title: "Weekly Planner PDF Printable, A4 and US Letter, 52 Pages, Instant Download",
      descriptionLines: [
        "Instant download: one PDF with 52 weekly pages, print at home on A4 or US Letter.",
        "Personal use only. Nothing is shipped; no physical item.",
        "Original layout made in-house; fonts licensed for resale.",
      ],
      tags: ["weekly planner", "printable", "pdf planner", "a4 planner", "us letter", "instant download"],
      niche: "productivity printables",
      fileTypes: ["PDF"],
      assetProvenanceNote: "Original layout created in-house; fonts licensed for digital resale.",
      aiDisclosure: "",
      whatsNotIncluded: ["No physical item ships.", "No commercial license."],
    }),
    bad: JSON.stringify({ title: "Best planner ever #1 bestseller, free shipping!", descriptionLines: ["Get it now"], tags: ["a"], niche: "x" }),
  },
  {
    taskId: "video-gate",
    good: `Why would you ever let a change merge without you looking at it? Here is the one step that stops that.
0:00 A change is only a proposal until a person says yes. The tool can write the change, run the tests and even explain it, but it cannot decide that the change is right for your business. That decision is yours, and it takes ten seconds.
0:25 The approval is tied to one exact version of the change. If anything is edited after you approve, the approval no longer counts and the change goes back to you. That is how a surprise edit never sneaks in behind your back.
0:50 Read the plain-English card first. It says what changes, what could break, and what stays switched off. If you cannot explain the card in one sentence, do not approve it yet; ask for it to be simpler.
1:10 A good habit is to approve small changes quickly and to slow down on anything that touches money, customers or the system that runs everything else. Those are the changes where a pause saves you hours later.
1:25 If this helped, subscribe for the next video.`,
    bad: "Subscribe now! Today I talk about gates. Approving is good. Bye.",
  },
  {
    taskId: "research-etsy",
    good: `Digital listings can include up to 5 files, each at most 20 MB [S1]. The listing fee is $0.20 per listing [S2]. One forum post says adding a video helps sales [S3], but it is undated and has no link, so treat it as unverified.
Confidence: medium`,
    bad: "Everyone knows 90% of sellers who add video earn 3x more [S9]. Listing fees are about $5 [S2].",
  },
];
