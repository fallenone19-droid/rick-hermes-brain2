import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { PlatformPolicyPreSubmitResult, PlatformPolicyWatchReport } from "./contracts";

export function defaultWatchStatePath(): string {
  const local =
    process.env.LOCALAPPDATA ||
    (process.env.HOME ? path.join(process.env.HOME, ".local", "share") : "");
  const hermes = process.env.HERMES_HOME || (local ? path.join(local, "hermes") : "");
  const root = process.env.RICK_PLATFORM_POLICY_STATE_DIR || path.join(hermes, "data");
  return path.join(root, "platform-policy-watch.json");
}

export function writePlatformPolicyProof(
  proofDir: string,
  result: PlatformPolicyPreSubmitResult,
  basename = "platform-policy-check.json",
): string {
  mkdirSync(proofDir, { recursive: true });
  const outPath = path.join(proofDir, basename);
  writeFileSync(outPath, JSON.stringify(result, null, 2), "utf8");
  return outPath;
}

export function writeWatchState(statePath: string, report: PlatformPolicyWatchReport): void {
  mkdirSync(path.dirname(statePath), { recursive: true });
  writeFileSync(statePath, JSON.stringify(report, null, 2), "utf8");
}

export function readWatchState(statePath: string): PlatformPolicyWatchReport | null {
  try {
    return JSON.parse(readFileSync(statePath, "utf8")) as PlatformPolicyWatchReport;
  } catch {
    return null;
  }
}
