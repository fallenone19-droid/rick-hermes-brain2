import fs from "node:fs";
import path from "node:path";
import { ROADMAP_ITEM, TEARDOWN_KIND, type MarketingPlatform } from "./contracts";
import { validateEvidenceRef } from "./evidence";
import { teardownDir } from "./paths";
import type { CompetitorTeardown, TeardownCompetitorSlot } from "./types";

function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function emptyCompetitorSlots(): TeardownCompetitorSlot[] {
  return Array.from({ length: 10 }, (_, i) => ({
    rank: i + 1,
    label: "",
    hook: "",
    coverNotes: "",
    priceNotes: "",
    pacingNotes: "",
    tagsVisible: "",
    postingCadence: "",
    reviewThemes: "",
    differentiator: "",
    evidence: [],
    whyTheyWin: "",
  }));
}

export function buildTeardownScaffold(opts: {
  nicheId: string;
  nicheLabel: string;
  platform: MarketingPlatform;
  pickMethod: string;
  now?: Date;
}): CompetitorTeardown {
  const now = opts.now ?? new Date();
  const pickedAt = now.toISOString().slice(0, 10);
  return {
    kind: TEARDOWN_KIND,
    roadmap_item: ROADMAP_ITEM,
    nicheId: opts.nicheId,
    nicheLabel: opts.nicheLabel,
    platform: opts.platform,
    pickedAt,
    pickMethod: opts.pickMethod,
    competitors: emptyCompetitorSlots(),
    patternSummary: "",
    templateFromTeardown: "",
    reCheckBy: addDays(pickedAt, 90),
  };
}

export function validateTeardown(doc: CompetitorTeardown): string[] {
  const errors: string[] = [];
  if (doc.kind !== TEARDOWN_KIND) errors.push("invalid kind");
  if (!doc.nicheId?.trim()) errors.push("missing nicheId");
  if (doc.competitors.length !== 10) errors.push("teardown requires exactly 10 competitors");
  for (const c of doc.competitors) {
    for (const ev of c.evidence) {
      errors.push(...validateEvidenceRef(ev).map((e) => `rank ${c.rank}: ${e}`));
    }
  }
  return errors;
}

export function teardownPath(hermesHome: string, nicheId: string): string {
  return path.join(teardownDir(hermesHome), `${nicheId}.json`);
}

export function writeTeardownScaffold(
  hermesHome: string,
  doc: CompetitorTeardown,
): string {
  const errors = validateTeardown(doc);
  if (errors.length) throw new Error(`Teardown validation failed: ${errors.join("; ")}`);
  const file = teardownPath(hermesHome, doc.nicheId);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(doc, null, 2));
  return file;
}

export function readTeardown(hermesHome: string, nicheId: string): CompetitorTeardown | null {
  const file = teardownPath(hermesHome, nicheId);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, "utf8")) as CompetitorTeardown;
}
