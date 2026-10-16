import { spawnSync } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";

const TAR_TIMEOUT_MS = 120_000;

function runTar(args: string[], cwd?: string): void {
  const result = spawnSync("tar", args, {
    cwd,
    encoding: "buffer",
    timeout: TAR_TIMEOUT_MS,
  });
  if (result.error) {
    throw new Error(`TAR_FAILED: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || Buffer.alloc(0))
      .toString("utf8")
      .slice(0, 200);
    throw new Error(`TAR_EXIT_${result.status}: ${detail}`);
  }
}

export async function createTarGz(
  sourceDir: string,
  archivePath: string,
): Promise<void> {
  await fsp.mkdir(path.dirname(archivePath), { recursive: true });
  const parent = path.dirname(sourceDir);
  const base = path.basename(sourceDir);
  runTar(["-czf", archivePath, "-C", parent, base]);
  if (!fs.existsSync(archivePath)) {
    throw new Error("TAR_OUTPUT_MISSING");
  }
}

export async function extractTarGz(
  archivePath: string,
  destDir: string,
): Promise<void> {
  await fsp.mkdir(destDir, { recursive: true, mode: 0o700 });
  runTar(["-xzf", archivePath, "-C", destDir]);
}
