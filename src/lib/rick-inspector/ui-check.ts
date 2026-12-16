/**
 * UI pull requests must show the real page next to the approved mockup (Michael 2026-10-18, after the live chat did not match the
 * approved mockup). A PR that changes what Michael SEES needs screenshots of the LIVE page at 1920x1080, 1366x768 and phone width,
 * taken from this exact patch, next to its mockup, in RickVault/.../Claude Handoff/ui-checks/<PR>/ (scripts/rick-ui-check.mjs makes them).
 * Without them the PR is sent back; with them the Inspector opens them and compares. A UI PR that does not match its mockup cannot pass.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const DEFAULT_UI_CHECKS_ROOT = "/mnt/c/Users/falle/OneDrive/Desktop/RickVault/02 Current State/Claude Handoff/ui-checks";
export const UI_CHECK_FILES = ["shot-1920x1080.png", "shot-1366x768.png", "shot-390x844.png", "mockup.png", "compare.png", "CHECK.md"] as const;

/** Files that change what Michael sees on the Command Center or the phone app. */
const UI_FILE = [
  /^control-center\/public\/.*\.(css|js)$/,
  /^control-center\/lib\/(modern-home|layout|stage-[a-z]-pages|plain-pages|.*-pages?)\.js$/,
  /^control-center\/lib\/.*(html|view|render|tile|panel)\.js$/,
  /^android\/rick\/.*\.(kt|xml)$/,
];

export function isUiPr(changedFiles: readonly string[]): boolean {
  return changedFiles.some((f) => UI_FILE.some((re) => re.test(f)));
}

export function uiChecksRoot(env: NodeJS.ProcessEnv = process.env): string {
  return env.RICK_UI_CHECKS_DIR || DEFAULT_UI_CHECKS_ROOT;
}

export type UiCheckState =
  | { required: false }
  | { required: true; ok: false; reason: string; fix: string }
  | { required: true; ok: true; dir: string };

/** The patch id the screenshots were taken from is written in CHECK.md as `PATCH_ID: <id>`. */
export function readCheckPatchId(dir: string): string | null {
  try {
    return /^PATCH_ID:[ \t]*(\S+)[ \t]*$/m.exec(fs.readFileSync(path.join(dir, "CHECK.md"), "utf8"))?.[1] ?? null;
  } catch {
    return null;
  }
}

/** Pure on its inputs plus the folder on disk. */
export function validateUiCheck(opts: { pr: number; changedFiles: readonly string[]; patchId: string | null; root?: string }): UiCheckState {
  if (!isUiPr(opts.changedFiles)) return { required: false };
  const dir = path.join(opts.root ?? uiChecksRoot(), String(opts.pr));
  const how = `Run \`node scripts/rick-ui-check.mjs --pr ${opts.pr} --mockup <the approved mockup png>\` after your last commit, then gate again.`;
  const missing = UI_CHECK_FILES.filter((f) => !fs.existsSync(path.join(dir, f)));
  if (missing.length) return { required: true, ok: false, reason: `This pull request changes what Michael sees, so it needs real screenshots next to the approved mockup. Missing in ${dir}: ${missing.join(", ")}.`, fix: how };
  const taken = readCheckPatchId(dir);
  if (!taken) return { required: true, ok: false, reason: `The screenshots in ${dir} do not say which patch they were taken from (CHECK.md has no PATCH_ID line).`, fix: how };
  // If the gate cannot work out this pull request's patch, old screenshots cannot be shown to match it: refuse rather than accept.
  if (!opts.patchId) return { required: true, ok: false, reason: `The patch of this pull request could not be worked out, so the screenshots in ${dir} cannot be shown to be from it.`, fix: how };
  if (taken !== opts.patchId) return { required: true, ok: false, reason: `The screenshots in ${dir} were taken from an older version of this pull request (patch ${taken.slice(0, 10)}, now ${opts.patchId.slice(0, 10)}).`, fix: how };
  return { required: true, ok: true, dir };
}

/** A second page's evidence (scripts/rick-ui-check.mjs --extra-path), optional and all-or-nothing: no separate mockup,
 * judged only for clipping/legibility/leaked internals. Default label matches the script's default ("detail"). */
function extraPageFiles(label = "detail"): readonly string[] {
  return [`shot-${label}-1920x1080.png`, `shot-${label}-1366x768.png`, `shot-${label}-390x844.png`];
}

/** Copies the images into a temp folder the Inspector may read; returns the paths to name in its prompt. */
export function stageUiCheck(dir: string, pr: number, opts: { extraLabel?: string } = {}): { dir: string; files: Record<string, string> } {
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), `rick-ui-check-${pr}-`));
  const files: Record<string, string> = {};
  for (const f of UI_CHECK_FILES) {
    if (f === "CHECK.md") continue;
    fs.copyFileSync(path.join(dir, f), path.join(dest, f));
    files[f] = path.join(dest, f);
  }
  const extra = extraPageFiles(opts.extraLabel);
  if (extra.every((f) => fs.existsSync(path.join(dir, f)))) {
    for (const f of extra) {
      fs.copyFileSync(path.join(dir, f), path.join(dest, f));
      files[f] = path.join(dest, f);
    }
  }
  return { dir: dest, files };
}

export function uiCheckPromptSection(files: Record<string, string>, opts: { extraLabel?: string } = {}): string {
  const extra = new Set(extraPageFiles(opts.extraLabel));
  const mainFiles = Object.entries(files).filter(([name]) => !extra.has(name));
  const extraFiles = Object.entries(files).filter(([name]) => extra.has(name));
  return [
    "UI CHECK (this pull request changes what Michael sees)",
    "Open these images with the Read tool and LOOK at them. They are real screenshots of the live page taken from this patch, next to the mockup Michael approved:",
    ...mainFiles.map(([name, p]) => `- ${name}: ${p}`),
    "Compare the live page with the mockup, at each size. Judge only what you can see, and name each difference (what the mockup shows, what the live page shows).",
    "Automatic FAIL (cap the grade at D): the live page's layout is visibly not the mockup's (missing or extra panels, wrong columns, empty areas the mockup uses); any text or control cut off, overlapping or running outside its box at any of the three sizes; developer wording, internal codes or raw timestamps visible to Michael; the screenshots look empty, an error page or a sign-in page.",
    ...(extraFiles.length
      ? [
          "",
          "A SECOND page is also attached, with no approved mockup of its own (nothing to compare it against) — judge it only for the same automatic-FAIL list above (clipping, cut-off text, leaked internal paths/codes, empty/error/sign-in screens), not for matching a mockup:",
          ...extraFiles.map(([name, p]) => `- ${name}: ${p}`),
        ]
      : []),
    "If you cannot open the images, say so and fail: do not guess.",
  ].join("\n");
}
