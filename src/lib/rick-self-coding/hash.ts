import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { normalizeRelPath } from "./scope";
import type { DiffHashRecord } from "./types";

export function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

export function hashFileContents(contents: Record<string, string>): string {
  const keys = Object.keys(contents).sort();
  const payload = keys.map((k) => `${k}\n${sha256(contents[k]!)}`).join("\n");
  return sha256(payload);
}

function listFilesRecursive(absDir: string, acc: string[] = []): string[] {
  if (!existsSync(absDir)) return acc;
  for (const name of readdirSync(absDir)) {
    const abs = path.join(absDir, name);
    const st = statSync(abs);
    if (st.isDirectory()) {
      if (name === "node_modules" || name === ".git") continue;
      listFilesRecursive(abs, acc);
    } else {
      acc.push(abs);
    }
  }
  return acc;
}

export function snapshotTree(
  root: string,
  relFiles?: string[],
): Record<string, string> {
  const out: Record<string, string> = {};
  if (relFiles) {
    for (const rel of relFiles) {
      const abs = path.join(root, rel);
      if (!existsSync(abs)) continue;
      out[normalizeRelPath(rel)] = readFileSync(abs, "utf8");
    }
    return out;
  }
  for (const abs of listFilesRecursive(root)) {
    const rel = normalizeRelPath(path.relative(root, abs));
    out[rel] = readFileSync(abs, "utf8");
  }
  return out;
}

export function diffSnapshots(
  before: Record<string, string>,
  after: Record<string, string>,
): DiffHashRecord {
  const beforeKeys = new Set(Object.keys(before));
  const afterKeys = new Set(Object.keys(after));
  const changedFiles: string[] = [];
  const addedFiles: string[] = [];
  const deletedFiles: string[] = [];
  for (const k of afterKeys) {
    if (!beforeKeys.has(k)) addedFiles.push(k);
    else if (before[k] !== after[k]) changedFiles.push(k);
  }
  for (const k of beforeKeys) {
    if (!afterKeys.has(k)) deletedFiles.push(k);
  }
  changedFiles.sort();
  addedFiles.sort();
  deletedFiles.sort();
  const baselineTreeHash = hashFileContents(before);
  const finalTreeHash = hashFileContents(after);
  const sourceDiffHash = sha256(
    JSON.stringify({ changedFiles, addedFiles, deletedFiles, finalTreeHash }),
  );
  return {
    baselineTreeHash,
    finalTreeHash,
    sourceDiffHash,
    changedFiles: [...changedFiles, ...addedFiles],
    addedFiles,
    deletedFiles,
  };
}
