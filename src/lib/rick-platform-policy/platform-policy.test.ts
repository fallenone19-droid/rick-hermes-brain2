import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { runPlatformPolicyPreSubmit } from "./check";
import { listStaleRuleIds, loadPolicyCatalog, resetPolicyCatalogCache } from "./catalog";
import { patchPlatformPolicySkillNote } from "./skill-note";
import { runPlatformPolicyWatch } from "./watch";

const made: string[] = [];
const tmpDir = (prefix: string) => {
  const d = mkdtempSync(path.join(tmpdir(), prefix));
  made.push(d);
  return d;
};
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

test("pre-submit blocks multi-account evasion signal", () => {
  const r = runPlatformPolicyPreSubmit({
    platform: "etsy",
    title: "Neutral planner pack",
    signals: ["multi_account_evade"],
    now: new Date("2026-10-16T12:00:00.000Z"),
  });
  assert.equal(r.status, "BLOCKED");
});

test("pre-submit flags undisclosed AI on KDP", () => {
  const r = runPlatformPolicyPreSubmit({
    platform: "amazon_kdp",
    title: "Activity book",
    usesAiContent: true,
    aiDisclosurePresent: false,
    now: new Date("2026-10-16T12:00:00.000Z"),
  });
  assert.equal(r.status, "REVIEW_REQUIRED");
});

test("pre-submit blocks regulated advice patterns on YouTube", () => {
  const r = runPlatformPolicyPreSubmit({
    platform: "youtube",
    title: "Daily stock pick signals",
    description: "Not investment advice but buy these tickers",
    now: new Date("2026-10-16T12:00:00.000Z"),
  });
  assert.equal(r.status, "BLOCKED");
});

test("watch pass writes state in temp dir", async () => {
  const dir = tmpDir("pp-watch-");
  const statePath = path.join(dir, "state.json");
  const report = await runPlatformPolicyWatch({
    mode: "fixture",
    statePath,
    now: new Date("2026-10-16T12:00:00.000Z"),
  });
  assert.equal(report.rulesTotal, loadPolicyCatalog().rules.length);
  assert.ok(readFileSync(statePath, "utf8").includes("michael-rick-platform-policy-watch"));
});

test("skill note patch inserts rule table", () => {
  resetPolicyCatalogCache();
  const dir = tmpDir("pp-note-");
  const notePath = path.join(dir, "platform-policy.md");
  writeFileSync(
    notePath,
    "---\ntitle: test\n---\n\n# Platform policy\n\n## Avenue playbooks\n\n| x |\n",
    "utf8",
  );
  const ok = patchPlatformPolicySkillNote({
    skillNotePath: notePath,
    catalog: loadPolicyCatalog(),
    now: new Date("2026-10-16T12:00:00.000Z"),
    who: "test",
    changeSummary: "unit test",
  });
  assert.equal(ok, true);
  const body = readFileSync(notePath, "utf8");
  assert.ok(body.includes("## Rule catalog (machine-checked)"));
  assert.ok(body.includes("global-no-multi-account-evasion") || body.includes("Never use multiple accounts"));
});

test("stale rules detected when checked date is old", () => {
  const stale = listStaleRuleIds(new Date("2027-02-01T12:00:00.000Z"));
  assert.ok(stale.length >= 1);
});

test("facts become signals: the KDP daily cap, TikTok and Reels clips, and app-store labels now fire", () => {
  const now = new Date("2026-10-16T12:00:00.000Z");
  const kdp = (n: number) => runPlatformPolicyPreSubmit({ platform: "amazon_kdp", title: "Puzzle book", facts: { kdpTitlesSubmittedLast24h: n }, now });
  assert.equal(kdp(2).status, "PASS");
  assert.equal(kdp(3).status, "REVIEW_REQUIRED");
  assert.ok(kdp(3).hits.some((h) => h.ruleId === "kdp-new-title-cap"));
  const clip = runPlatformPolicyPreSubmit({ platform: "tiktok", title: "Funny clip", facts: { hasForeignWatermark: true, isRepostOfOthersClip: true }, now });
  assert.equal(clip.status, "BLOCKED");
  const reel = runPlatformPolicyPreSubmit({ platform: "meta_reels", title: "Dance", facts: { usesCommercialMusic: true, musicLicenceRecorded: false }, now });
  assert.equal(reel.status, "REVIEW_REQUIRED");
  assert.equal(runPlatformPolicyPreSubmit({ platform: "meta_reels", title: "Dance", facts: { usesCommercialMusic: true, musicLicenceRecorded: true }, now }).status, "PASS");
  const app = runPlatformPolicyPreSubmit({ platform: "apple_app_store", title: "App", facts: { dataTypesCollected: ["email", "location"], dataTypesDeclared: ["email"] }, now });
  assert.equal(app.status, "REVIEW_REQUIRED");
  assert.equal(runPlatformPolicyPreSubmit({ platform: "google_play", title: "App", facts: { dataTypesCollected: ["email"], dataTypesDeclared: ["Email"] }, now }).status, "PASS");
});

const PAGE = (extra: string) => `<html><head><style>x{}</style><script>var a=1</script></head><body><p>${"Sellers must not reuse content that is not their own work. ".repeat(20)}${extra}</p></body></html>`;
const fakeFetch = (pages: Record<string, string | number>) => async (url: string) => {
  const v = pages[url];
  if (typeof v === "number") return { ok: false, status: v, text: async () => "" };
  return { ok: true, status: 200, text: async () => v ?? "" };
};

test("live watch really fetches the rule pages, remembers their text, and flags a page whose text changed", async () => {
  const dir = tmpDir("pp-live-");
  const statePath = path.join(dir, "state.json");
  const urls = [...new Set(loadPolicyCatalog().rules.map((r) => r.source).filter((s) => s.startsWith("https://")))];
  assert.ok(urls.length >= 5);
  const pages = Object.fromEntries(urls.map((u) => [u, PAGE("v1")]));
  const first = await runPlatformPolicyWatch({ mode: "live", statePath, fetchImpl: fakeFetch(pages), now: new Date("2026-10-16T12:00:00.000Z") });
  assert.equal(first.pageChecks.length, urls.length);
  assert.ok(first.pageChecks.every((p) => p.status === "FIRST_SEEN" && p.textHash));
  const second = await runPlatformPolicyWatch({ mode: "live", statePath, fetchImpl: fakeFetch(pages), now: new Date("2026-10-17T12:00:00.000Z") });
  assert.ok(second.pageChecks.every((p) => p.status === "UNCHANGED"));
  assert.deepEqual(second.changedRuleIds, []);
  // one page changes its rule text; one is blocked
  const changed = { ...pages, [urls[0]]: PAGE("v2 - new rule: no AI art"), [urls[1]]: 403 };
  const third = await runPlatformPolicyWatch({ mode: "live", statePath, fetchImpl: fakeFetch(changed), now: new Date("2026-10-18T12:00:00.000Z") });
  assert.equal(third.pageChecks.find((p) => p.url === urls[0])?.status, "CHANGED");
  assert.equal(third.pageChecks.find((p) => p.url === urls[1])?.status, "UNREADABLE");
  assert.ok(third.changedRuleIds.length >= 1);
  assert.match(third.note, /CHANGED rule pages/);
  // the blocked page keeps its last good hash, so the next good fetch is compared with a real earlier copy
  const fourth = await runPlatformPolicyWatch({ mode: "live", statePath, fetchImpl: fakeFetch(changed && { ...changed, [urls[1]]: PAGE("v1") }), now: new Date("2026-10-19T12:00:00.000Z") });
  assert.equal(fourth.pageChecks.find((p) => p.url === urls[1])?.status, "UNCHANGED");
});

test("fixture watch says plainly that nothing was fetched", async () => {
  const dir = tmpDir("pp-fix-");
  const r = await runPlatformPolicyWatch({ mode: "fixture", statePath: path.join(dir, "s.json"), now: new Date("2026-10-16T12:00:00.000Z") });
  assert.deepEqual(r.pageChecks, []);
  assert.match(r.note, /nothing was fetched/);
});

test("a fixture pass does not wipe what the live pass learned, and a change stays pending until a person re-reads the rule", async () => {
  const dir = tmpDir("pp-keep-");
  const statePath = path.join(dir, "state.json");
  const urls = [...new Set(loadPolicyCatalog().rules.map((r) => r.source).filter((s) => s.startsWith("https://")))];
  const pages = Object.fromEntries(urls.map((u) => [u, PAGE("v1")]));
  await runPlatformPolicyWatch({ mode: "live", statePath, fetchImpl: fakeFetch(pages), now: new Date("2026-10-17T12:00:00.000Z") });
  // a fixture pass in between fetches nothing and must keep the hashes
  const fixture = await runPlatformPolicyWatch({ mode: "fixture", statePath, now: new Date("2026-10-18T12:00:00.000Z") });
  assert.equal(fixture.pageChecks.length, urls.length);
  // the next live pass sees one page changed: it is CHANGED (not FIRST_SEEN)
  const changed = { ...pages, [urls[0]]: PAGE("v2 - new rule") };
  const live = await runPlatformPolicyWatch({ mode: "live", statePath, fetchImpl: fakeFetch(changed), now: new Date("2026-10-19T12:00:00.000Z") });
  assert.equal(live.pageChecks.find((p) => p.url === urls[0])?.status, "CHANGED");
  assert.ok(live.pendingReview.length >= 1);
  // the next live pass: the page text is now the same as the last run, but nobody has re-read the rule, so it is STILL pending
  const again = await runPlatformPolicyWatch({ mode: "live", statePath, fetchImpl: fakeFetch(changed), now: new Date("2026-10-20T12:00:00.000Z") });
  assert.equal(again.pageChecks.find((p) => p.url === urls[0])?.status, "UNCHANGED");
  assert.deepEqual(again.changedRuleIds, live.changedRuleIds);
  // a fixture pass also keeps reporting it
  assert.deepEqual((await runPlatformPolicyWatch({ mode: "fixture", statePath, now: new Date("2026-10-21T12:00:00.000Z") })).changedRuleIds, live.changedRuleIds);
});

test("the skill note says which rules only a person can re-read", async () => {
  const { pageCheckLabel } = await import("./skill-note");
  assert.match(pageCheckLabel({ id: "a", source: "Roadmap note" }, []), /manual re-read only/);
  assert.match(pageCheckLabel({ id: "a", source: "https://x.test/p" }, [{ url: "https://x.test/p", ruleIds: ["a"], status: "UNREADABLE", textHash: null, chars: 0, fetchedAt: "" }]), /manual re-read only/);
  assert.equal(pageCheckLabel({ id: "a", source: "https://x.test/p" }, [{ url: "https://x.test/p", ruleIds: ["a"], status: "UNCHANGED", textHash: "h", chars: 900, fetchedAt: "" }]), "unchanged");
});

test("a page whose text differs on every load is UNSTABLE, never a false CHANGED, and a same-day change stays pending", async () => {
  const dir = tmpDir("pp-unstable-");
  const statePath = path.join(dir, "state.json");
  const url = loadPolicyCatalog().rules.map((r) => r.source).find((s) => s.startsWith("https://"))!;
  let n = 0;
  const noisy = async () => ({ ok: true, status: 200, text: async () => PAGE(`session token ${n++}`) });
  const stable = async () => ({ ok: true, status: 200, text: async () => PAGE("stable") });
  const first = await runPlatformPolicyWatch({ mode: "live", statePath, fetchImpl: stable as never, now: new Date("2026-10-17T12:00:00.000Z") });
  assert.equal(first.pageChecks.find((p) => p.url === url)?.status, "FIRST_SEEN");
  for (const day of ["2026-10-18", "2026-10-19"]) {
    const r = await runPlatformPolicyWatch({ mode: "live", statePath, fetchImpl: noisy as never, now: new Date(`${day}T12:00:00.000Z`) });
    const c = r.pageChecks.find((p) => p.url === url)!;
    assert.equal(c.status, "UNSTABLE");
    assert.equal(c.textHash, first.pageChecks.find((p) => p.url === url)!.textHash, "the last good copy is kept");
    assert.deepEqual(r.changedRuleIds, []);
  }
  // a real change on a rule whose last human re-read is the same day it is found is still reported
  const rule = loadPolicyCatalog().rules.find((r) => r.source === url)!;
  const sameDay = new Date(`${rule.dateChecked}T20:00:00.000Z`);
  const dir2 = tmpDir("pp-sameday-");
  const sp2 = path.join(dir2, "s.json");
  await runPlatformPolicyWatch({ mode: "live", statePath: sp2, fetchImpl: stable as never, now: sameDay });
  const changed = async () => ({ ok: true, status: 200, text: async () => PAGE("a new rule appeared") });
  const r2 = await runPlatformPolicyWatch({ mode: "live", statePath: sp2, fetchImpl: changed as never, now: sameDay });
  assert.ok(r2.changedRuleIds.includes(rule.id));
});

test("the weekly watch is due only when no live run happened in the last week, runs once, and can be switched off", async () => {
  const { weeklyWatchDue, runWeeklyWatchIfDue } = await import("./weekly");
  const now = new Date("2026-10-30T12:00:00.000Z");
  assert.equal(weeklyWatchDue(null, now), true);
  assert.equal(weeklyWatchDue("2026-10-25T12:00:00.000Z", now), false);
  assert.equal(weeklyWatchDue("2026-10-23T12:00:00.000Z", now), true);
  const home = tmpDir("pp-weekly-");
  const urls = [...new Set(loadPolicyCatalog().rules.map((r) => r.source).filter((s) => s.startsWith("https://")))];
  const pages = Object.fromEntries(urls.map((u) => [u, PAGE("v1")]));
  const run = (o: Parameters<typeof runPlatformPolicyWatch>[0]) => runPlatformPolicyWatch({ ...o, fetchImpl: fakeFetch(pages) });
  const line = await runWeeklyWatchIfDue({ hermesHome: home, now, run, env: {} });
  assert.match(line ?? "", /^Weekly platform policy check: fetched \d+ rule pages: 0 unchanged, \d+ first seen/);
  assert.equal(await runWeeklyWatchIfDue({ hermesHome: home, now: new Date("2026-10-31T12:00:00.000Z"), run, env: {} }), null, "ran yesterday: not due");
  const later = await runWeeklyWatchIfDue({ hermesHome: home, now: new Date("2026-11-07T12:00:00.000Z"), run, env: {} });
  assert.match(later ?? "", /\d+ unchanged/);
  writeFileSync(path.join(home, "RICK_POLICY_WATCH.json"), JSON.stringify({ enabled: false }));
  assert.equal(await runWeeklyWatchIfDue({ hermesHome: home, now: new Date("2026-12-31T12:00:00.000Z"), run, env: {} }), null, "switched off");
});

test("wiring: the scheduled doctor really calls the weekly watch in its pass (a commented-out or moved call fails this)", () => {
  const raw = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../scripts/rick-loop-doctor.mts"), "utf8");
  const code = raw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  assert.match(code, /from "\.\.\/src\/lib\/rick-platform-policy\/weekly"/);
  const call = code.indexOf("runWeeklyWatchIfDue({ hermesHome: hermes })");
  const before = code.indexOf("inspectorReadiness()");
  const after = code.indexOf("const rows = gates();");
  assert.ok(call > before && before > 0 && call < after, "the call sits in the per-pass block between the readiness line and the gates");
  assert.match(code.slice(call - 80, call), /await Promise\.race/);
});

test("a fixture pass or a pass with no network does not count as the weekly run, and the weekly state file follows the same folder as the script", async () => {
  const { runWeeklyWatchIfDue, lastLiveRun, weeklyStatePath } = await import("./weekly");
  const home = tmpDir("pp-weekly2-");
  const now = new Date("2026-11-01T12:00:00.000Z");
  const urls = [...new Set(loadPolicyCatalog().rules.map((r) => r.source).filter((s) => s.startsWith("https://")))];
  const statePath = weeklyStatePath(home, {} as NodeJS.ProcessEnv);
  assert.equal(statePath, path.join(home, "data", "platform-policy-watch.json"));
  assert.equal(weeklyStatePath(home, { RICK_PLATFORM_POLICY_STATE_DIR: "/x/state" } as unknown as NodeJS.ProcessEnv), "/x/state/platform-policy-watch.json");
  // no network: every page unreadable -> not stamped, message says it will be retried
  const down = (o: Parameters<typeof runPlatformPolicyWatch>[0]) => runPlatformPolicyWatch({ ...o, fetchImpl: fakeFetch(Object.fromEntries(urls.map((u) => [u, 503]))) });
  assert.match((await runWeeklyWatchIfDue({ hermesHome: home, now, run: down, env: {} })) ?? "", /no rule page could be fetched.*next pass/);
  assert.equal(lastLiveRun(statePath), null);
  // and it does not hammer the sites: no second try within 6 hours
  assert.equal(await runWeeklyWatchIfDue({ hermesHome: home, now: new Date(now.getTime() + 3600_000), run: down, env: {} }), null);
  // a good live pass stamps it; a later fixture pass keeps the stamp
  const up = (o: Parameters<typeof runPlatformPolicyWatch>[0]) => runPlatformPolicyWatch({ ...o, fetchImpl: fakeFetch(Object.fromEntries(urls.map((u) => [u, PAGE("v1")]))) });
  await runWeeklyWatchIfDue({ hermesHome: home, now: new Date(now.getTime() + 7 * 3600_000), run: up, env: {} });
  assert.equal(lastLiveRun(statePath), new Date(now.getTime() + 7 * 3600_000).toISOString());
  await runPlatformPolicyWatch({ mode: "fixture", statePath, now: new Date("2026-11-02T12:00:00.000Z") });
  assert.equal(lastLiveRun(statePath), new Date(now.getTime() + 7 * 3600_000).toISOString(), "a fixture pass does not erase the live stamp");
  assert.equal(await runWeeklyWatchIfDue({ hermesHome: home, now: new Date("2026-11-03T12:00:00.000Z"), run: up, env: {} }), null, "so the weekly check is not run again early");
});
