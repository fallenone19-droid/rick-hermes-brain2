/**
 * Sellable-Rick license rule (Michael, 2026-10-19). Rick Studio and FFmpeg may NEVER be inside a copy of Rick that is packaged to be sold or hosted for others.
 *   - Rick Studio is for Michael's personal use only.
 *   - FFmpeg (LGPL) is allowed only unmodified and only inside Rick Studio.
 * The sellable Rick itself stays MIT / Apache-2.0 / BSD / ISC (MPL-2.0 unmodified), see license-policy.ts. If Rick is ever sold, a lawyer must look at it first.
 * `checkSellablePackage` is the check the packaging step runs on the list of files (and the dependency names) of the packaged copy: ANY hit fails it.
 */
import fs from "node:fs";
import path from "node:path";

export type SellableViolation = { path: string; rule: "rick-studio" | "ffmpeg"; why: string };

const WHY: Record<SellableViolation["rule"], string> = {
  "rick-studio": "Rick Studio is personal-use only (Michael, 2026-10-19): it must not be in a sellable Rick.",
  ffmpeg: "FFmpeg (LGPL) is allowed only unmodified inside Rick Studio (Michael, 2026-10-19): it must not be in a sellable Rick.",
};

const STUDIO_SEGMENT = /(^|[^a-z0-9])rick[-_ /]?studio([^a-z0-9]|$)/i;
/** The Command Center's own Rick Studio panel (studio.js, studio-page.js, studio.test.js) is Rick Studio code inside this repo: a file or folder called "studio" counts. */
const STUDIO_NAME = /(^|[-_.])studio([-_.]|$)/i;
const FFMPEG_SEGMENT = /ffmpeg/i;
const FFMPEG_BINARY = /^(ffmpeg|ffprobe|ffplay)(\.exe)?$/i;
const FFMPEG_LIB = /^(lib)?(avcodec|avformat|avutil|avfilter|avdevice|swscale|swresample|postproc)([-._]|$)/i;
const FFMPEG_DEPENDENCY = /^(fluent-ffmpeg|ffmpeg-static|ffprobe-static|@ffmpeg(-installer)?\/.+|ffmpeg-python|imageio-ffmpeg|ffmpeg|ffprobe|python-ffmpeg|av|pyav)$/i;

/** The rule a path (relative, any slash style) breaks, or null. Every folder and file name on the path counts. */
export function sellableViolationForPath(relPath: string): SellableViolation["rule"] | null {
  const parts = String(relPath).split(/[\\/]+/).filter(Boolean);
  if (parts.some((p) => STUDIO_SEGMENT.test(p) || STUDIO_NAME.test(p))) return "rick-studio";
  for (const p of parts) {
    if (FFMPEG_SEGMENT.test(p) || FFMPEG_BINARY.test(p) || FFMPEG_LIB.test(p)) return "ffmpeg";
  }
  return null;
}

/** The rule a declared dependency name breaks (package.json, requirements.txt), or null. */
export function sellableViolationForDependency(name: string): SellableViolation["rule"] | null {
  const n = String(name).trim().replace(/[<>=!~;\[].*$/, "").trim();
  if (STUDIO_SEGMENT.test(n)) return "rick-studio";
  return FFMPEG_DEPENDENCY.test(n) || FFMPEG_SEGMENT.test(n) ? "ffmpeg" : null;
}

/** Pure. All violations in a packaged copy: its file list and the dependency names it declares. Empty = clean. */
export function checkSellablePackage(opts: { files: readonly string[]; dependencies?: ReadonlyArray<{ from: string; name: string }> }): SellableViolation[] {
  const out: SellableViolation[] = [];
  for (const file of opts.files) {
    const rule = sellableViolationForPath(file);
    if (rule) out.push({ path: file, rule, why: WHY[rule] });
  }
  for (const dep of opts.dependencies ?? []) {
    const rule = sellableViolationForDependency(dep.name);
    if (rule) out.push({ path: `${dep.from} -> ${dep.name}`, rule, why: WHY[rule] });
  }
  return out;
}

/** Walks a real folder (the packaged copy): every file path, plus the dependency names in package.json files and requirements*.txt. A folder that cannot be read, or a package.json that cannot be parsed, is a failure (the caller must fail on `unreadable`), never a pass. */
export function scanPackagedFolder(root: string): { files: string[]; dependencies: Array<{ from: string; name: string }>; unreadable: string[] } {
  const files: string[] = [];
  const dependencies: Array<{ from: string; name: string }> = [];
  const unreadable: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(root, full).split(path.sep).join("/");
      if (entry.isDirectory()) {
        files.push(`${rel}/`);
        walk(full);
        continue;
      }
      files.push(rel);
      if (entry.name === "package.json") {
        try {
          const pkg = JSON.parse(fs.readFileSync(full, "utf8")) as Record<string, Record<string, string> | undefined>;
          for (const key of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
            for (const name of Object.keys(pkg[key] ?? {})) dependencies.push({ from: rel, name });
          }
        } catch {
          unreadable.push(rel);
        }
      } else if (/^requirements.*\.txt$/i.test(entry.name)) {
        for (const line of fs.readFileSync(full, "utf8").split(/\r?\n/)) {
          const name = line.trim();
          if (name && !name.startsWith("#") && !name.startsWith("-")) dependencies.push({ from: rel, name });
        }
      }
    }
  };
  walk(root);
  return { files, dependencies, unreadable };
}
