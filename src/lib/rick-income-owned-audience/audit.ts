import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { runActivityBookPipeline } from "../rick-activity-books/pipeline";
import { runEtsyGatePipeline } from "../rick-income-etsy-gate/pipeline";
import { buildKidsPuzzleTemplate } from "../rick-income-kids-puzzle-game-template/build";
import { buildLocalSiteDemos } from "../rick-income-local-sites-demos/build";
import { buildLocalSiteProposals } from "../rick-income-local-sites-proposals/build";
import { runKidsPrintablesPipeline } from "../rick-kids-printables/pipeline";
import { FIXTURE_SIGNUP_RE, activeOwnedAudienceList, descriptionIncludesOwnedAudienceCta } from "./cta";
import { OWNED_AUDIENCE_CTA_MARKER, type IncomeProductKind, type ProductCtaAuditRow } from "./contracts";
import { PRODUCT_CTA_REGISTRY } from "./registry";

function row(productKind: ProductCtaAuditRow["productKind"], productId: string, pass: boolean, detail: string): ProductCtaAuditRow {
  return { productKind, productId, pass, detail };
}

const TEXT_EXT = /\.(txt|md|json|html)$/i;

/** Every text file the producer wrote (listing drafts, README, snippets, proposals, demo pages), read back from disk. */
function readProducedText(dir: string, out: { rel: string; text: string }[] = [], base = dir): { rel: string; text: string }[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === "node_modules" || name === "pages") continue;
      readProducedText(full, out, base);
    } else if (TEXT_EXT.test(name) && statSync(full).size < 2_000_000) {
      out.push({ rel: path.relative(base, full), text: readFileSync(full, "utf8") });
    }
  }
  return out;
}

/** The files that are product copy a buyer or prospect reads (not manifests of the run itself). */
const COPY_FILE = /(listing-draft|kdp-listing-snippet|store-listing-snippet|README|demos[\\/][^\\/]+[\\/]index\.html|proposals[\\/].+\.md)/i;

/**
 * Judge ONE producer by what it actually wrote. With a real signup list configured every piece of product copy must carry the
 * call to action; with none configured, none may carry one, and in both cases no fixture link may appear anywhere.
 */
export function judgeProducedCopy(kind: IncomeProductKind, productId: string, files: { rel: string; text: string }[]): ProductCtaAuditRow {
  const list = activeOwnedAudienceList();
  const copy = files.filter((f) => COPY_FILE.test(f.rel));
  const leaked = files.filter((f) => FIXTURE_SIGNUP_RE.test(f.text)).map((f) => f.rel);
  if (!copy.length) return row(kind, productId, false, "the producer wrote no product copy to check");
  if (leaked.length) return row(kind, productId, false, `a fixture signup link is in finished copy: ${leaked.slice(0, 3).join(", ")}`);
  if (list) {
    const missing = copy.filter((f) => !descriptionIncludesOwnedAudienceCta(f.text, list)).map((f) => f.rel);
    return missing.length ? row(kind, productId, false, `real list is configured but ${missing.length} copy file(s) lack the call to action: ${missing.slice(0, 3).join(", ")}`) : row(kind, productId, true, `all ${copy.length} copy file(s) carry the real list link`);
  }
  const marked = copy.filter((f) => f.text.includes(OWNED_AUDIENCE_CTA_MARKER)).map((f) => f.rel);
  return marked.length ? row(kind, productId, false, `no real list is configured but copy carries a call to action: ${marked.slice(0, 3).join(", ")}`) : row(kind, productId, true, `no signup page exists yet, so ${copy.length} copy file(s) carry no signup link (pending Michael's real list)`);
}

function withTemp<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(path.join(tmpdir(), "oa-audit-"));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Runs each REAL income producer into a temp folder and reads back what it wrote. Nothing is sampled in memory or built by the
 * audit itself: if a producer stops writing the call to action, or writes a fixture link, this fails.
 */
export function auditIncomeProductCtas(repoRoot?: string): ProductCtaAuditRow[] {
  const root = path.resolve(repoRoot ?? process.cwd());
  const now = new Date("2026-10-16T12:00:00.000Z");
  const results: ProductCtaAuditRow[] = [];
  const attempt = (kind: IncomeProductKind, id: string, produce: (dir: string) => void) => {
    try {
      results.push(withTemp((dir) => { produce(dir); return judgeProducedCopy(kind, id, readProducedText(dir)); }));
    } catch (e) {
      results.push(row(kind, id, false, `the producer failed: ${e instanceof Error ? e.message : String(e)}`));
    }
  };

  attempt("kids_printables", "default_packs", (dir) => void runKidsPrintablesPipeline({ outputRoot: dir, now }));
  attempt("etsy_gate", "default_specs", (dir) => void runEtsyGatePipeline({ outputRoot: dir, now } as never));
  attempt("activity_book", "default_pipeline", (dir) => void runActivityBookPipeline({ outputRoot: dir, now }));
  attempt("kids_puzzle_template", "sunny_puzzle_garden", (dir) => {
    const r = buildKidsPuzzleTemplate({ repoRoot: root, outputDir: path.join(dir, "game") });
    if (r.status !== "OK") throw new Error(r.error);
  });
  attempt("local_site_demo", "fixture_batch", (dir) => {
    const r = buildLocalSiteDemos({ repoRoot: root, outputDir: path.join(dir, "demos") });
    if (r.status !== "OK") throw new Error(String((r as { error?: string }).error));
  });
  attempt("local_site_proposal", "batch_001", (dir) => {
    const r = buildLocalSiteProposals({ repoRoot: root, outputDir: path.join(dir, "proposals-out") });
    if (r.status !== "OK") throw new Error(String((r as { error?: string }).error));
  });

  const auditedKinds = new Set(results.map((r) => r.productKind));
  for (const e of PRODUCT_CTA_REGISTRY) {
    if (!auditedKinds.has(e.productKind)) results.push(row(e.productKind, e.productId, false, "registry entry has no producer in the audit"));
  }
  return results;
}

export function allCtaAuditsPass(rows: ProductCtaAuditRow[]): boolean {
  return rows.length > 0 && rows.every((r) => r.pass);
}

export function defaultRepoAudienceConfigPath(repoRoot: string): string {
  return path.join(
    repoRoot,
    "rick",
    "income",
    "owned-audience",
    "config",
    "list.fixture.json",
  );
}
