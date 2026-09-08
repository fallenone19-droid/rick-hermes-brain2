/**
 * Stage 5 editorial run orchestration — status only. DRAFT/EDIT != CANON.
 */
import { getBible } from "./continuity-persistence";
import {
  getEditorialRun,
  listProposals,
  listRuns,
  saveEditorialRun,
} from "./editorial-persistence";
import { newBookId, nowIso } from "./ids";
import {
  EDITORIAL_CANON_SEPARATION,
  EDITORIAL_SAFETY_FLAGS,
} from "./stage5-contracts";
import type { EditorialRun, EditType } from "./stage5-contracts";

export async function startEditorialRun(opts: {
  bibleId: string;
  layers?: EditType[];
  manuscriptVersion?: number;
}): Promise<{ ok: boolean; text: string; run?: EditorialRun }> {
  const bible = await getBible(opts.bibleId);
  if (!bible) {
    return { ok: false, text: `BLOCKED: Book Bible not found: ${opts.bibleId}` };
  }
  const now = nowIso();
  const run: EditorialRun = {
    id: newBookId("erun"),
    bibleId: bible.id,
    bookId: bible.bookId,
    status: "RUNNING",
    layersRequested: opts.layers ?? [],
    proposalIds: [],
    manuscriptVersion: opts.manuscriptVersion ?? 1,
    bibleVersion: bible.version,
    openIssueCount: 0,
    acceptedCount: 0,
    rejectedCount: 0,
    createdAt: now,
    updatedAt: now,
    provenance: [
      {
        source: "books-stage5-editorial-run",
        dataKind: "DERIVED",
        note: "Editorial run started",
      },
    ],
    safety: EDITORIAL_SAFETY_FLAGS,
    canonSeparation: EDITORIAL_CANON_SEPARATION,
    notes: [],
  };
  await saveEditorialRun(run);
  return {
    ok: true,
    text: [
      `EditorialRun ${run.id} → RUNNING for bible ${bible.id}`,
      "EDITORIAL CHANGES != CANON AUTOMATICALLY",
      "Flow: DRAFT -> EDIT PROPOSAL -> VERIFY -> ACCEPT -> CANON UPDATE",
      "AUTONOMOUS PUBLISHING: DISABLED · KDP: DISABLED",
    ].join("\n"),
    run,
  };
}

export async function getEditorialStatus(
  runOrBibleId: string,
): Promise<{
  ok: boolean;
  text: string;
  run?: EditorialRun;
  runs?: EditorialRun[];
}> {
  const run = await getEditorialRun(runOrBibleId);
  if (run) {
    const proposals = await listProposals({ runId: run.id });
    const openIssues = proposals.reduce(
      (n, p) => n + p.issues.filter((i) => i.status === "OPEN" && i.blocking).length,
      0,
    );
    return {
      ok: true,
      text: [
        `EditorialRun ${run.id} status=${run.status}`,
        `Proposals: ${proposals.length} (accepted=${run.acceptedCount} rejected=${run.rejectedCount})`,
        `Open blocking issues: ${openIssues}`,
        "EDITORIAL CHANGES != CANON AUTOMATICALLY",
      ].join("\n"),
      run,
    };
  }
  const runs = await listRuns(runOrBibleId);
  return {
    ok: true,
    text: [
      `Bible ${runOrBibleId}: ${runs.length} editorial run(s)`,
      ...runs.slice(0, 10).map((r) => `- ${r.id} ${r.status}`),
    ].join("\n"),
    runs,
  };
}
