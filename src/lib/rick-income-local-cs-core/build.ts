import fs from "node:fs";
import path from "node:path";
import { LOCAL_CS_SAFETY, ROADMAP_ITEM } from "./contracts.js";
import { compileKnowledgePack } from "./knowledge.js";
import { renderFollowUpDraft, renderGateReadme, renderThemeVars, knowledgeJsonString } from "./render.js";
import { runQualityCheck } from "./quality.js";
import type { BuildLocalCsCoreResult, LocalCsClientsBundle } from "./types.js";
import { validateClientsBundle } from "./validate.js";

const INLINE_STYLE = /\bstyle\s*=/i;
const INLINE_TAG_STYLE = /<style\b/i;

export function widgetAppDir(repoRoot: string): string {
  return path.join(repoRoot, "rick", "income", "local-cs-core", "widget-app");
}

export function resolveClientsPath(repoRoot: string, env: NodeJS.ProcessEnv = process.env): string {
  if (env.RICK_LOCAL_CS_CLIENTS) return path.resolve(env.RICK_LOCAL_CS_CLIENTS);
  const privatePath = path.join(repoRoot, "rick", "income", "local-cs-core", "config", "clients.private.json");
  if (fs.existsSync(privatePath)) return privatePath;
  return path.join(repoRoot, "rick", "income", "local-cs-core", "config", "clients.fixture.json");
}

export function isFixtureClients(clientsPath: string): boolean {
  return path.basename(clientsPath) === "clients.fixture.json";
}

export function defaultOutputDir(repoRoot: string, env: NodeJS.ProcessEnv = process.env, clientsPath?: string): string {
  if (env.RICK_LOCAL_CS_OUT) return path.resolve(env.RICK_LOCAL_CS_OUT);
  const folder = clientsPath && !isFixtureClients(clientsPath) ? "dist-private" : "dist";
  return path.join(repoRoot, "rick", "income", "local-cs-core", folder);
}

export function loadClientsBundle(filePath: string): LocalCsClientsBundle {
  const raw = JSON.parse(fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
  const checked = validateClientsBundle(raw);
  if (!checked.ok) throw new Error(checked.error);
  return checked.bundle;
}

function copyDir(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  for (const name of fs.readdirSync(src)) {
    const from = path.join(src, name);
    const to = path.join(dest, name);
    const st = fs.statSync(from);
    if (st.isDirectory()) copyDir(from, to);
    else fs.copyFileSync(from, to);
  }
}

function assertHtmlPolicy(html: string, label: string): void {
  if (INLINE_STYLE.test(html)) throw new Error(`${label}: inline style attributes are not allowed`);
  if (INLINE_TAG_STYLE.test(html)) throw new Error(`${label}: inline style blocks are not allowed`);
}

export function buildLocalCsCore(options: {
  repoRoot: string;
  clientsPath?: string;
  outputDir?: string;
  env?: NodeJS.ProcessEnv;
}): BuildLocalCsCoreResult {
  const env = options.env ?? process.env;
  const repoRoot = path.resolve(options.repoRoot);
  const clientsPath = options.clientsPath ?? resolveClientsPath(repoRoot, env);
  const outputDir = options.outputDir ?? defaultOutputDir(repoRoot, env, clientsPath);
  const built: string[] = [];
  const qualities: { slug: string; quality: ReturnType<typeof runQualityCheck> }[] = [];

  try {
    const bundle = loadClientsBundle(clientsPath);
    const appSrc = widgetAppDir(repoRoot);
    if (!fs.existsSync(appSrc)) throw new Error(`widget-app missing at ${appSrc}`);

    fs.mkdirSync(outputDir, { recursive: true });

    for (const client of bundle.clients) {
      const quality = runQualityCheck(client);
      qualities.push({ slug: client.slug, quality });
      if (quality.status !== "PASS") {
        const manifest = {
          schemaVersion: 1,
          roadmapItem: ROADMAP_ITEM,
          builtAt: new Date().toISOString(),
          clientsPath: path.basename(clientsPath),
          status: "QUALITY_FAIL",
          failures: qualities.filter((q) => q.quality.status !== "PASS"),
        };
        fs.writeFileSync(path.join(outputDir, "manifest.json"), JSON.stringify(manifest, null, 2), "utf8");
        return {
          status: "QUALITY_FAIL",
          outputDir,
          built,
          quality,
          error: `Quality check FAIL for ${client.slug}`,
        };
      }

      const clientDir = path.join(outputDir, client.slug);
      if (fs.existsSync(clientDir)) fs.rmSync(clientDir, { recursive: true, force: true });
      copyDir(appSrc, clientDir);

      const pack = compileKnowledgePack(client);
      fs.writeFileSync(path.join(clientDir, "js", "knowledge.json"), knowledgeJsonString(pack), "utf8");
      fs.writeFileSync(path.join(clientDir, "theme-vars.css"), renderThemeVars(client), "utf8");

      const html = fs.readFileSync(path.join(clientDir, "index.html"), "utf8");
      assertHtmlPolicy(html, client.slug);

      const followDir = path.join(clientDir, "follow-up-drafts");
      fs.mkdirSync(followDir, { recursive: true });
      for (const template of client.followUpTemplates) {
        fs.writeFileSync(
          path.join(followDir, `${template.id}.md`),
          renderFollowUpDraft(template, client),
          "utf8",
        );
      }

      fs.writeFileSync(
        path.join(clientDir, "GATE-READINESS.md"),
        renderGateReadme(client, quality.status),
        "utf8",
      );

      const clientManifest = {
        schemaVersion: 1,
        roadmapItem: ROADMAP_ITEM,
        clientId: client.clientId,
        slug: client.slug,
        builtAt: new Date().toISOString(),
        safety: LOCAL_CS_SAFETY,
        quality,
        commercialTerms: client.commercialTerms ?? null,
        confidential: !isFixtureClients(clientsPath),
      };
      fs.writeFileSync(path.join(clientDir, "manifest.json"), JSON.stringify(clientManifest, null, 2), "utf8");
      built.push(client.slug);
    }

    const rootManifest = {
      schemaVersion: 1,
      roadmapItem: ROADMAP_ITEM,
      taskId: bundle.taskId ?? null,
      builtAt: new Date().toISOString(),
      clientsFile: path.basename(clientsPath),
      confidential: !isFixtureClients(clientsPath),
      safety: LOCAL_CS_SAFETY,
      built,
    };
    fs.writeFileSync(path.join(outputDir, "manifest.json"), JSON.stringify(rootManifest, null, 2), "utf8");

    return {
      status: "OK",
      outputDir,
      built,
      quality: qualities[qualities.length - 1]?.quality ?? runQualityCheck(bundle.clients[0]),
    };
  } catch (e) {
    return {
      status: "ERROR",
      outputDir,
      built,
      quality: {
        status: "FAIL",
        checks: [{ id: "build", pass: false, detail: (e as Error).message }],
        checkedAt: new Date().toISOString(),
      },
      error: (e as Error).message,
    };
  }
}
