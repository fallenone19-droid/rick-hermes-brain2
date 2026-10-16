import { assertNoFixtureSignupUrl } from "../rick-income-owned-audience/cta";
import fs from "node:fs";
import path from "node:path";
import type { BuildDemosResult, LocalSitesResearchBundle } from "./types.js";
import { validateResearchBundle } from "./validate.js";
import { renderIndexHtml, renderStyles } from "./render.js";

const INLINE_STYLE = /\bstyle\s*=/i;
const INLINE_TAG_STYLE = /<style\b/i;

export function resolveResearchPath(repoRoot: string, env: NodeJS.ProcessEnv = process.env): string {
  if (env.RICK_LOCAL_SITES_RESEARCH) {
    return path.resolve(env.RICK_LOCAL_SITES_RESEARCH);
  }
  const privatePath = path.join(
    repoRoot,
    "rick",
    "income",
    "local-sites-demos",
    "research",
    "prospects.private.json",
  );
  if (fs.existsSync(privatePath)) return privatePath;
  return path.join(
    repoRoot,
    "rick",
    "income",
    "local-sites-demos",
    "research",
    "prospects.fixture.json",
  );
}

/** True only for the committed codename fixture. Any other research file (the private one, or an override) is real. */
export function isFixtureResearch(researchPath: string): boolean {
  return path.basename(researchPath) === "prospects.fixture.json";
}

/**
 * Where demos are written when no output folder is given.
 * - fixture research -> `demos/` (tracked: codename-only previews)
 * - anything else (real prospects) -> `demos-private/`, which is gitignored, so real business names can never be
 *   committed by accident.
 * RICK_LOCAL_SITES_DEMOS_OUT still wins when set.
 */
export function defaultOutputDir(repoRoot: string, env: NodeJS.ProcessEnv = process.env, researchPath?: string): string {
  if (env.RICK_LOCAL_SITES_DEMOS_OUT) {
    return path.resolve(env.RICK_LOCAL_SITES_DEMOS_OUT);
  }
  const folder = researchPath && !isFixtureResearch(researchPath) ? "demos-private" : "demos";
  return path.join(repoRoot, "rick", "income", "local-sites-demos", folder);
}

export function loadResearchBundle(filePath: string): LocalSitesResearchBundle {
  const raw = JSON.parse(fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
  const checked = validateResearchBundle(raw);
  if (!checked.ok) throw new Error(checked.error);
  return checked.bundle;
}

export function assertDemoHtmlPolicy(html: string, label: string): void {
  if (INLINE_STYLE.test(html)) throw new Error(`${label}: inline style attributes are not allowed`);
  if (INLINE_TAG_STYLE.test(html)) throw new Error(`${label}: inline style blocks are not allowed`);
}

export function buildLocalSiteDemos(options: {
  repoRoot: string;
  researchPath?: string;
  outputDir?: string;
  env?: NodeJS.ProcessEnv;
}): BuildDemosResult {
  const env = options.env ?? process.env;
  const repoRoot = path.resolve(options.repoRoot);
  const researchPath = options.researchPath ?? resolveResearchPath(repoRoot, env);
  const outputDir = options.outputDir ?? defaultOutputDir(repoRoot, env, researchPath);

  try {
    const bundle = loadResearchBundle(researchPath);
    fs.mkdirSync(outputDir, { recursive: true });

    const built: string[] = [];
    for (const prospect of bundle.prospects) {
      const siteDir = path.join(outputDir, prospect.demoSlug);
      fs.mkdirSync(siteDir, { recursive: true });
      const html = renderIndexHtml(prospect);
      const css = renderStyles(prospect);
      assertDemoHtmlPolicy(html, prospect.demoSlug);
      assertNoFixtureSignupUrl(`demo:${prospect.demoSlug}`, html);
      fs.writeFileSync(path.join(siteDir, "index.html"), html, "utf8");
      fs.writeFileSync(path.join(siteDir, "styles.css"), css, "utf8");
      built.push(prospect.demoSlug);
    }

    const manifest = {
      schemaVersion: 1,
      roadmapItem: bundle.roadmapItem,
      taskId: bundle.taskId ?? null,
      builtAt: new Date().toISOString(),
      researchFile: path.basename(researchPath),
      demos: bundle.prospects.map((p) => ({
        prospectId: p.prospectId,
        demoSlug: p.demoSlug,
        trade: p.trade,
        entry: `${p.demoSlug}/index.html`,
      })),
      confidential: !isFixtureResearch(researchPath),
    };
    fs.writeFileSync(
      path.join(outputDir, "manifest.json"),
      JSON.stringify(manifest, null, 2) + "\n",
      "utf8",
    );

    fs.writeFileSync(
      path.join(outputDir, "index.html"),
      renderGalleryIndex(manifest.demos),
      "utf8",
    );
    fs.writeFileSync(path.join(outputDir, "gallery.css"), renderGalleryCss(), "utf8");

    return { status: "OK", outputDir, built };
  } catch (e) {
    return {
      status: "FAIL",
      outputDir,
      built: [],
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

type ManifestDemo = {
  prospectId: string;
  demoSlug: string;
  trade: string;
  entry: string;
};

function renderGalleryCss(): string {
  return `body { font-family: system-ui, sans-serif; margin: 0; background: #f1f5f9; color: #0f172a; }
.wrap { max-width: 720px; margin: 0 auto; padding: 2rem 1.25rem; }
h1 { font-size: 1.6rem; }
.note { font-size: 0.9rem; color: #475569; }
ul { padding-left: 1.2rem; }
a { color: #0f4c81; }
`;
}

function renderGalleryIndex(demos: ManifestDemo[]): string {
  const items = demos
    .map(
      (d) =>
        `<li><a href="${d.entry}">${d.demoSlug}</a> — ${d.trade} <span class="note">(${d.prospectId})</span></li>`,
    )
    .join("\n");
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <meta name="robots" content="noindex, nofollow"/>
  <title>Local site demos — index</title>
  <link rel="stylesheet" href="gallery.css"/>
</head>
<body>
  <div class="wrap">
    <h1>Local business website demos</h1>
    <p class="note">Confidential previews. Do not contact businesses. Open a slug to view the replacement concept.</p>
    <ul>
${items}
    </ul>
  </div>
</body>
</html>
`;
}
