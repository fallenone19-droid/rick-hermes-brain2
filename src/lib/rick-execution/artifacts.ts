/**
 * Artifact registry for local execution outputs.
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  ensureExecutionDirs,
  executionArtifactsRoot,
  resolveExecutionPath,
  sha256,
} from "./roots";
import { saveArtifact } from "./persistence";
import { emitExecutionEvent } from "./events";
import { newExecId } from "./persistence";
import type { ArtifactRecord } from "./types";

export async function registerArtifact(opts: {
  taskId: string;
  projectId?: string;
  absOrRelPath: string;
  type: string;
  requestId?: string;
  content?: string;
}): Promise<ArtifactRecord> {
  await ensureExecutionDirs();
  let abs = opts.absOrRelPath;
  let hash: string;

  if (opts.content != null) {
    const name = path.basename(opts.absOrRelPath);
    abs = path.join(executionArtifactsRoot(), name);
    await fs.writeFile(abs, opts.content, "utf8");
    hash = sha256(opts.content);
  } else {
    const resolved = await resolveExecutionPath(opts.absOrRelPath);
    if (!resolved.ok) {
      throw new Error(`Artifact path blocked: ${resolved.reason}`);
    }
    abs = resolved.abs;
    const buf = await fs.readFile(abs);
    hash = sha256(buf);
  }

  const art: ArtifactRecord = {
    artifactId: newExecId("art"),
    taskId: opts.taskId,
    projectId: opts.projectId,
    path: abs,
    type: opts.type,
    createdAt: new Date().toISOString(),
    hash,
    verificationStatus: "VERIFIED",
    requestId: opts.requestId,
  };
  await saveArtifact(art);
  await emitExecutionEvent({
    kind: "ARTIFACT_CREATED",
    message: `Artifact ${art.type}: ${path.basename(abs)}`,
    taskId: opts.taskId,
    requestId: opts.requestId,
    significance: "notable",
  });
  return art;
}
