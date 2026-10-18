---
title: Level 1 plan — KDP research skill pack
type: plan
roadmap_item: plan-skill-pack-kdp-research
task_id: rt_f0662a6f913a
area: amazon-kdp
last_verified: 2026-10-18
next_review_due: 2027-01-16
confidence: high for the code path below; low for any KDP dollar figure
has_real_results: no
---

# KDP research: what Rick may read, how a source is cited, how a niche is chosen

**Decision:** do not choose a KDP niche and do not publish an income band until two fetched pages, from two different sites, support every money claim. Claude Code's build adds one function, `refuseUnsourcedKdpDecision`, and calls it from `runResearch` in `src/lib/rick-research/pipeline.ts` at both places that build the opportunity card (the live-search failure card around lines 436–449, and the main card around lines 793–802). The words of the rule go into the existing research-note pack (`skills/research-note/SKILL.md`), which already owns roadmap item `income-kdp-research` (`skills/index.json` line 287). Lasting KDP facts stay in `RickVault/07 Knowledge/Skills/amazon-kdp.md`. This file is the Level 1 plan `plansReady` looks for (`src/lib/rick-loop-doctor/trust-ladder.ts` lines 119–120). It is the only file this pull request adds.

A sale is not recommended, so profit per sale is not computed. The inputs are unread. See the profit worksheet below.

## What this file is

`amazon-kdp.md` is the single playbook (145 lines, read 2026-10-18). This plan does not replace it and does not add `kdp-research.md` or `books-kdp.md`. A second skill-pack folder whose recognise words include "research" or "niche" would make `packForTask` return no pack: `src/lib/rick-skill-packs/packs.ts` lines 41–49 keep a word match only when exactly one pack hits. `skills/research-note/SKILL.md` line 10 already tells a worker that Amazon blocks bots and that a gap stays empty. That sentence is the rule that failed. The build merges three short KDP sentences into that same file. It does not open a parallel pack.

## 1. WHAT IS WRONG

The Inspector's record is `skills/research-note/examples/bad/README.md` lines 6–7 (file is 7 lines):

> KDP research (731 C, 738 D, 740 C: escalated after three fails). The research tool could not read Amazon, fell back on Rick's own notes and had no sources; the income bands rested on per-sale royalties that were not sourced. Line 7.

Line 7 of that note points at research-note rubric MUST 7, which is `skills/research-note/RUBRIC.md` line 8: "If the tool could not read a source, the note says so and does not guess." The same order is `skills/research-note/SKILL.md` line 10. The bodies of pull requests 731, 738 and 740 are not in this checkout. The sentence above is the failure record I can follow.

The rule did not stop the notes because nothing on the research path refuses the card.

- Skill packs ship switched off. `src/lib/rick-skill-packs/packs.ts` line 4 says `RICK_SKILL_PACKS.json {"enabled": true}` turns them on. `readPackConfig` is true only when that flag is exactly true (`packs.ts` lines 74–79). `skillPackSection` returns an empty string when the flag is off (`src/lib/rick-worker-orchestrator/worker-launch-prompt.ts` lines 41–48). A rubric that is not in the prompt cannot stop the worker. Whether Michael's PC has the flag on is unknown from this checkout.
- When a live search returns pages and every fetch fails, `runResearch` pushes the warning "Snippets are NOT equivalent to fetched page content." (`pipeline.ts` lines 738–745) and then still scores a niche from the question text (`nicheFromQuestion`, lines 134–137, called at lines 793–794) and stores that card (`maybePersistRun` at line 1137).
- When live Brave search fails, the same function still builds a card from the question (`pipeline.ts` lines 436–449) and saves the failed run with that card (line 519). The comment on line 433 says fixture fallback is forbidden. The niche string is still the question.
- `formatGatedResearchAnswer` (`src/lib/rick-research/verification/answer-gate.ts` lines 211–223) is the gate that was supposed to hold an answer. A search of this repo for `formatGatedResearchAnswer(` finds only that definition. `pipeline.ts` does not call it. Inside the gate, status `INSUFFICIENT_EVIDENCE` is `allowed: true` (lines 58–66). `CONFIDENT_PATTERNS` (lines 98–99) matches words like "guaranteed" and "the best option". It does not match a royalty or a dollar amount.
- `compareOpportunities` names `WINNER (score only)` from `longTermScore` (`src/lib/rick-research/recommend.ts` lines 96–104). `scoreOpportunity` says invented metrics are forbidden and then emits a 0–10 score with basis `HEURISTIC` (`src/lib/rick-research/score.ts` lines 132–142 and 167–186).
- `bridgeBookResearch` returns `ok: true` and uses `run.card.niche` as the summary while also recording that native retailer sales are unavailable (`src/lib/rick-books/research-bridge.ts` lines 39–59).
- Official KDP help is not on the official-host list. `OFFICIAL_PLATFORM_HOSTS` in `src/lib/rick-research/source-classify.ts` lines 8–19 names Etsy, Google, YouTube and the IRS. `amazon.com` is a marketplace host (lines 65–72). `kdp.amazon.com` is therefore classified with the marketplace, not as platform policy. The seed list does name two KDP help URLs (`src/lib/rick-research/cost/known-sources.ts` lines 16–28, including `https://kdp.amazon.com/en_US/help/topic/G200672390`). `classifySource` does not read that list.
- A 503 is a network error, not a stop. `mapHttpStatus` maps 401 and 403 to `BLOCKED` and any status at or above 500 to `NETWORK_ERROR` (`src/lib/rick-research/adapters/page-fetch.ts` lines 49–54). `src/lib/rick-product-quality/bars.ts` lines 6–8 record that Amazon returned 503 on 2026-10-15 and that the comparable rows are search-result summaries. The export is `BARS` (line 112). There is no `PRODUCT_BARS` in that file.
- The playbook tells a worker to pick a niche in one line and leaves the royalty open. `RickVault/07 Knowledge/Skills/amazon-kdp.md` line 39 is "Pick niche". Line 128 is "Real royalty per unit for our trim/size choice." The file does not contain a royalty rate, a print cost, or a fee. Lines 18–19 have `next_review_due: 2026-01-13` before `last_verified: 2026-10-15`. That date pair is the defect the bad example already names for an earlier playbook pass (`skills/research-note/examples/bad/README.md` line 5).
- Book concepts already keep royalties null. `verifyConcept` requires `concept.commercial.royalties === null` (`src/lib/rick-books/verification.ts` lines 50–55). That check does not run on `runResearch`'s card and does not run on a markdown skill note. It stays as it is.

`scoreBookOpportunities` (`src/lib/rick-books/opportunity.ts` lines 46–106) still ranks three concepts with `clamp()` and the rationale "Not invented RPM" (line 75). It is a second niche ranker. This change does not call it. That hole is listed under risks.

## 2. THE SMALLEST CHANGE

One function, `refuseUnsourcedKdpDecision`, in a new file `src/lib/rick-research/kdp-niche-gate.ts`. `runResearch` calls it on the card it is about to keep, at both sites above. `compareNiches` (`pipeline.ts` lines 1175–1186) goes through `scoreNicheOnly` and then `runResearch`, so it inherits the same call. No protected loop file changes. No new timer. Skill packs stay switched off.

The function returns the same card, with the niche replaced by `UNCHOSEN` and a warning that names the missing page, when all of these are true:

- The question or the lane text matches KDP money or a KDP niche choice: `kdp`, `kindle direct`, `royalty`, `income band`, or `paperback royalty`. A question that only says "niche", and the phase 2 fixture "Preschool educational stories niche viability?" (`scripts/phase2-research-smoke.ts` lines 26–29), does not match.
- The run does not have two `PAGE_CONTENT` evidence rows whose hosts differ at the registrable domain, each with a non-empty excerpt and a retrieval time. A search snippet, a fixture row, and a quote of `amazon-kdp.md` or `bars.ts` do not count. The warning at `pipeline.ts` line 744 is the reason a snippet is excluded.
- The matched question is asking for a niche choice or for a price, fee, royalty, or profit. Two pages that were fetched and that contain no royalty still leave the income band unchosen. The function does not copy a number out of those pages into the card.

What it must never break (loop-fix invariants, `skills/loop-fix/SKILL.md` lines 14–20, plus the callers already on main):

- Fail closed. A missing evidence list, a thrown fetch, or an unknown status leaves the niche `UNCHOSEN`. It does not return the question text as a chosen niche.
- The phase 2 fixture card still has a `NICHE:` line, eight dimensions, and the STRAY sentence (`scripts/phase2-research-smoke.ts` lines 33–42). `research_compare` still contains `WINNER` for those non-KDP niches (line 91).
- `verifyConcept` still requires royalties null (`verification.ts` lines 50–55).
- Stage 6 and stage 7 still throw if raw evidence or claim text changes (`pipeline.ts` lines 825–829 and 852–857).
- Nothing is published, spent, sent, or merged. The vault note writer `researchRunToVaultNote` (`pipeline.ts` lines 1190–1193) stays propose-only.
- No read of `hermes.env`. No delete. Tests use a temp directory from `os.tmpdir()` via `scripts/with-test-tmp.mjs` and do not touch `/tmp/rick-loop-scheduled`.
- `RICK_SKILL_PACKS.json` is not turned on in this change.

The three sentences added to `skills/research-note/SKILL.md` (same rule, so the Inspector can score it) are:

1. What Rick may read for KDP: a page this run fetched (official KDP help when the fetch returns a body, plus one other site). An Amazon or KDP URL that comes back 401, 403, 429, or 500-and-above is unread. A search snippet is unread. A file in this repo is not a source for a number that file does not contain.
2. How a source is cited: `(source: URL, checked YYYY-MM-DD)`, fact or opinion, and two independent sites for any price, fee, royalty, or profit (`RickVault/07 Knowledge/Skills/research-method.md` lines 17–18). One source is marked `[SINGLE SOURCE]` and does not choose a niche.
3. How a niche is chosen: only when `refuseUnsourcedKdpDecision` leaves a niche other than `UNCHOSEN`. A heuristic score (`score.ts` line 132) does not choose it.

The date pair in `amazon-kdp.md` lines 18–19 is a real defect. It is not this function. Leave it for a later edit of that playbook so this change stays one function. When that edit happens, `next_review_due` has to be after `last_verified`.

## 3. THE TESTS TO WRITE

Each test imports `runResearch` or `compareNiches` from `src/lib/rick-research/pipeline.ts` and calls that function. The assertion sits in the test body. `HERMES_HOME`, the ledger, and the log dir point at a folder from `os.tmpdir()`. The test hashes `RickVault/07 Knowledge/Skills/amazon-kdp.md` before the call and again after it.

1. Drive `runResearch` with `mode: "live"`, question `Which KDP niche should we publish and what is the royalty per sale?`, and a `pageFetchDeps.fetchImpl` that returns HTTP 503 and an empty body for every URL. The card's niche is `UNCHOSEN`. The recommendation and the warnings contain no `$` amount. `amazon-kdp.md` bytes are unchanged. The only new files are under the temp home.
2. Drive `runResearch` the same way with `fetchImpl` returning HTTP 403. Same refusal. Same unchanged playbook.
3. Drive `runResearch` in live mode with Brave deps that return status `FAILED`. This hits the card built at `pipeline.ts` lines 436–449. The saved run status may be failed. The card niche is still `UNCHOSEN`, and the question text is not stored as the chosen niche.
4. Drive `runResearch` in live mode whose only evidence text is a paste of `amazon-kdp.md` (the playbook has no royalty rate) plus a paste of the `BARS` comments in `bars.ts`. Both are marked as repo files, not `PAGE_CONTENT` from two hosts. The card stays `UNCHOSEN`. Neither file's bytes change.
5. Drive `runResearch` with two `PAGE_CONTENT` rows from `kdp.amazon.com` and `www.irs.gov`, excerpts that contain no royalty, fee, or price. The niche stays `UNCHOSEN`. The two excerpts remain on the run. The function does not invent a rate to fill them.
6. Drive `compareNiches` with `nicheA: "KDP large-print maze royalty"` and `nicheB: "KDP sudoku income band"`, live mode, fetch 503. The comparison string does not contain `WINNER`.
7. Drive the existing phase 2 question through `runResearch`: `Preschool educational stories niche viability?`, `lane: "books"`, `mode: "fixture"`. The card still has a niche line equal to that question (trimmed), eight dimensions, and a recommendation that matches `does NOT start`. `compareNiches` on the two preschool niches in `scripts/phase2-research-smoke.ts` lines 66–70 still returns a comparison that contains `WINNER`.

## 4. THE BREAK TEST

In a scratch copy of `src/lib/rick-research/pipeline.ts`, remove the `refuseUnsourcedKdpDecision` call that sits on the main card (the call after `makeRecommendation` in the block that starts at line 799). Leave the function file in place. Run test 1. It must fail, because `nicheFromQuestion` (lines 134–137) will put the question text into `card.niche` and the assertion requires `UNCHOSEN`.

Then restore that call and remove only the call on the live-search failure card (the block at lines 436–449). Run test 3. It must fail for the same reason. If either test still passes, the assertion is not on the path `runResearch` saves, and it is not a test.

## 5. HOW TO PROVE IT

This plan was not run in the scheduled tree. The function does not exist yet, so there is no doctor log line for it. Proof is a later run, after the build is on the scheduled snapshot of main. That snapshot is `/tmp/rick-loop-scheduled` (`skills/loop-fix/SKILL.md` line 7). The proof step is bare PATH, no interactive profile, and the doctor log (`skills/loop-fix/SKILL.md` line 28).

From that tree:

```
env -i PATH=/usr/bin:/bin HOME="$HOME" bash -lc 'cd /tmp/rick-loop-scheduled && node scripts/with-test-tmp.mjs -- npx tsx --test src/lib/rick-research/kdp-niche-gate.test.ts && npx tsx scripts/phase2-research-smoke.ts'
```

`npm run smoke:phase2` is the same phase 2 script (`package.json` line 17). The preschool card must still print `NICHE:`. The compare tool must still print `WINNER`.

`npx tsx scripts/rick-reliability-drills.mts --all` is named on the loop-file smoke step (`skills/loop-fix/SKILL.md` line 27). This change does not touch the doctor, the reaper, the Inspector, or the guard. Run the drills only if a loop file was edited. This plan says not to edit one. A pass of the drills is not proof of the KDP gate.

No new npm script is required. No install-list edit is required, because no loop file imports the new module.

## 6. RISKS

- A matcher that treats every `lane: "books"` question, or the word "niche" alone, as KDP will fail `scripts/phase2-research-smoke.ts` lines 33–42 and line 91. The matcher stays on the KDP phrases in section 2.
- A matcher that looks only for the word "royalty" will let "Which KDP puzzle niche should we publish?" through, and `scoreOpportunity` will still attach a heuristic score (`score.ts` lines 167–186). The phrase list includes `kdp`.
- Counting a search snippet, or a price string in `bars.ts`, as a fetched page repeats the 731 failure. `bars.ts` lines 6–8 say those rows are summaries from 2026-10-15, after Amazon 503. They are not the two pages.
- Adding `skills/kdp-research/` with recognise words that overlap research-note turns `packForTask` into no pack (`packs.ts` lines 41–49). That is why the sentences go into `skills/research-note/SKILL.md`.
- Turning skill packs on is a separate switch. This change leaves them off (`packs.ts` line 4). The function has to refuse even when the prompt has no pack.
- `scoreBookOpportunities` (`opportunity.ts` lines 46–106) can still sort a book concept to the top with a clamped score. A later change calls the same function from there. It is out of this pull request so the change stays one function.
- `kdp.amazon.com` and `www.amazon.com` are blocked from this environment (fetch on 2026-10-18: domain not in the network allowlist). `bars.ts` lines 6–8 record Amazon 503 on 2026-10-15. Until a scheduled run actually stores two page bodies, every KDP niche question stays `UNCHOSEN`. That is the closed result.
- `RESEARCH-BLOCKER-OPTIONS.md` is named in the bad example (line 7) and is not in this checkout. I did not use it.
- Session notes, `ROADMAP.md`, `REVIEW.md`, `STATUS.txt`, and `PROGRESS.txt` are not mounted here. I did not re-check the doctor's live log.

## Profit worksheet (recommended option: do not choose a niche)

No sale is recommended. Profit per sale is not computed. Each input was looked for on 2026-10-18.

| Input | Value | Where I looked |
|---|---|---|
| List price | not read | `https://kdp.amazon.com/en_US/help/topic/G200634560` and `https://www.amazon.com/` — fetch refused, domain not on the allowlist, 2026-10-18 |
| Print cost | not read | same fetches |
| Royalty rate | not in the playbook | `amazon-kdp.md` line 128 asks for the rate and does not state one (file read 2026-10-18) |
| Platform fee | not read | `research-method.md` lines 17–18 require two sources before a fee can choose anything |
| Profit per sale | not computed | the four inputs above are missing, so there is no product to price |

I did not fill those cells from memory or from a search snippet. `pipeline.ts` line 744 says a snippet is not a fetched page.

## First step and the stop rule

Claude Code writes test 1 first, watches it fail, then adds the function and the two calls. The stop rule is the two-source rule already written at `research-method.md` line 18: a KDP niche or a money sentence with fewer than two fetched pages from two sites is refused. The number 2 is that rule. It is not a new score.

The cheap check is the mock 503 test. It makes no paid search call. A live Brave call stays behind the existing spending gate.

## Spot-check (three claims, read 2026-10-18)

1. Bad example, `skills/research-note/examples/bad/README.md` line 7, contains "per-sale royalties that were not sourced" and "Line 7." The file has 7 lines.
2. `pipeline.ts` line 744 contains "Snippets are NOT equivalent to fetched page content." Lines 793–794 call `scoreOpportunity` with `nicheFromQuestion` after that warning.
3. `amazon-kdp.md` line 18 is `last_verified: 2026-10-15` and line 19 is `next_review_due: 2026-01-13`. Line 128 does not contain a percent or a dollar amount.

## Update log

| Date | Who | What changed | Why |
|---|---|---|---|
| 2026-10-18 | Cursor worker (plan-skill-pack-kdp-research, rt_f0662a6f913a) | Added this plan only. No edit to `amazon-kdp.md`. | Level 1 plan. The task allows one file. The playbook stays the single KDP note. |
