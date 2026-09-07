/**
 * Safe file read/write/patch with hash tracking.
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  ensureExecutionDirs,
  executionBackupsRoot,
  resolveExecutionPath,
  sha256,
} from "./roots";
import type { FileChangeRecord } from "./types";
import { redactSecretsInText, scrubKnownEnvSecrets } from "@/lib/rick-cyber/redact";

const BINARY_HINT_RE = /[\x00-\x08\x0e-\x1f]/;

export type ReadFileResult =
  | {
      ok: true;
      path: string;
      content: string;
      truncated: boolean;
      hash: string;
      bytes: number;
    }
  | { ok: false; reason: string; status: "BLOCKED" | "FAILED" };

export async function safeReadFile(
  userPath: string,
  opts?: { maxBytes?: number },
): Promise<ReadFileResult> {
  const maxBytes = opts?.maxBytes ?? 512_000;
  const resolved = await resolveExecutionPath(userPath, {
    forWrite: false,
    allowProtectedRead: false,
  });
  if (!resolved.ok) {
    return { ok: false, reason: resolved.reason, status: "BLOCKED" };
  }
  try {
    const buf = await fs.readFile(resolved.abs);
    if (BINARY_HINT_RE.test(buf.slice(0, 1024).toString("binary"))) {
      return {
        ok: false,
        reason: "BINARY_FILE_NOT_DUMPED",
        status: "FAILED",
      };
    }
    const truncated = buf.length > maxBytes;
    const slice = buf.slice(0, maxBytes);
    let content = slice.toString("utf8");
    content = scrubKnownEnvSecrets(redactSecretsInText(content));
    return {
      ok: true,
      path: resolved.abs,
      content,
      truncated,
      hash: sha256(buf),
      bytes: buf.length,
    };
  } catch (e) {
    return {
      ok: false,
      reason: e instanceof Error ? e.message : "READ_FAILED",
      status: "FAILED",
    };
  }
}

export type WriteFileResult =
  | {
      ok: true;
      path: string;
      change: FileChangeRecord;
      dryRun: boolean;
    }
  | { ok: false; reason: string; status: "BLOCKED" | "FAILED" };

async function backupIfExists(abs: string): Promise<string | undefined> {
  try {
    await fs.access(abs);
  } catch {
    return undefined;
  }
  await ensureExecutionDirs();
  const stamp = Date.now().toString(36);
  const dest = path.join(
    executionBackupsRoot(),
    `${stamp}_${path.basename(abs)}.bak`,
  );
  await fs.copyFile(abs, dest);
  return dest;
}

export async function safeWriteFile(opts: {
  userPath: string;
  content: string;
  taskId: string;
  requestId: string;
  mode?: "DRY_RUN" | "APPLY_LOCAL";
}): Promise<WriteFileResult> {
  const resolved = await resolveExecutionPath(opts.userPath, { forWrite: true });
  if (!resolved.ok) {
    return { ok: false, reason: resolved.reason, status: "BLOCKED" };
  }
  let beforeHash: string | undefined;
  try {
    const prev = await fs.readFile(resolved.abs);
    beforeHash = sha256(prev);
  } catch {
    beforeHash = undefined;
  }
  const afterHash = sha256(opts.content);
  const change: FileChangeRecord = {
    path: resolved.abs,
    operation: beforeHash ? "WRITE" : "CREATE",
    beforeHash,
    afterHash,
    at: new Date().toISOString(),
    taskId: opts.taskId,
    requestId: opts.requestId,
  };
  if (opts.mode === "DRY_RUN") {
    return { ok: true, path: resolved.abs, change, dryRun: true };
  }
  await fs.mkdir(path.dirname(resolved.abs), { recursive: true });
  if (beforeHash) await backupIfExists(resolved.abs);
  await fs.writeFile(resolved.abs, opts.content, "utf8");
  return { ok: true, path: resolved.abs, change, dryRun: false };
}

export async function safePatchFile(opts: {
  userPath: string;
  ops: Array<{ search: string; replace: string }>;
  taskId: string;
  requestId: string;
  mode?: "DRY_RUN" | "APPLY_LOCAL";
  idempotencyKey?: string;
}): Promise<WriteFileResult & { alreadyApplied?: boolean; diffSummary?: string }> {
  const read = await safeReadFile(opts.userPath);
  if (!read.ok) {
    return { ok: false, reason: read.reason, status: read.status };
  }
  let next = read.content;
  let applied = 0;
  for (const op of opts.ops) {
    if (!next.includes(op.search)) {
      // Idempotent: if replace already present and search gone, treat as applied
      if (next.includes(op.replace) && !next.includes(op.search)) {
        continue;
      }
      return {
        ok: false,
        reason: `PATCH_SEARCH_NOT_FOUND: ${op.search.slice(0, 80)}`,
        status: "FAILED",
      };
    }
    const count = next.split(op.search).length - 1;
    if (count !== 1) {
      return {
        ok: false,
        reason: `PATCH_AMBIGUOUS (${count} matches)`,
        status: "FAILED",
      };
    }
    next = next.replace(op.search, op.replace);
    applied += 1;
  }
  if (applied === 0 && next === read.content) {
    // Already applied
    const resolved = await resolveExecutionPath(opts.userPath, { forWrite: true });
    if (!resolved.ok) {
      return { ok: false, reason: resolved.reason, status: "BLOCKED" };
    }
    return {
      ok: true,
      path: resolved.abs,
      alreadyApplied: true,
      dryRun: opts.mode === "DRY_RUN",
      change: {
        path: resolved.abs,
        operation: "PATCH",
        beforeHash: read.hash,
        afterHash: read.hash,
        at: new Date().toISOString(),
        taskId: opts.taskId,
        requestId: opts.requestId,
      },
      diffSummary: "(idempotent — no change)",
    };
  }
  const diffSummary = `patched ${applied} region(s); ${read.content.length} → ${next.length} chars`;
  const written = await safeWriteFile({
    userPath: opts.userPath,
    content: next,
    taskId: opts.taskId,
    requestId: opts.requestId,
    mode: opts.mode,
  });
  if (!written.ok) return written;
  return {
    ...written,
    change: { ...written.change, operation: "PATCH" },
    diffSummary,
  };
}

export async function safeCreateDirectory(opts: {
  userPath: string;
  taskId: string;
  requestId: string;
  mode?: "DRY_RUN" | "APPLY_LOCAL";
}): Promise<WriteFileResult> {
  const resolved = await resolveExecutionPath(opts.userPath, { forWrite: true });
  if (!resolved.ok) {
    return { ok: false, reason: resolved.reason, status: "BLOCKED" };
  }
  const change: FileChangeRecord = {
    path: resolved.abs,
    operation: "CREATE",
    afterHash: sha256(resolved.abs),
    at: new Date().toISOString(),
    taskId: opts.taskId,
    requestId: opts.requestId,
  };
  if (opts.mode === "DRY_RUN") {
    return { ok: true, path: resolved.abs, change, dryRun: true };
  }
  await fs.mkdir(resolved.abs, { recursive: true });
  return { ok: true, path: resolved.abs, change, dryRun: false };
}

export async function safeMoveFile(opts: {
  from: string;
  to: string;
  taskId: string;
  requestId: string;
  mode?: "DRY_RUN" | "APPLY_LOCAL";
}): Promise<WriteFileResult> {
  const src = await resolveExecutionPath(opts.from, { forWrite: true });
  const dst = await resolveExecutionPath(opts.to, { forWrite: true });
  if (!src.ok) return { ok: false, reason: src.reason, status: "BLOCKED" };
  if (!dst.ok) return { ok: false, reason: dst.reason, status: "BLOCKED" };
  const change: FileChangeRecord = {
    path: dst.abs,
    operation: "MOVE",
    at: new Date().toISOString(),
    taskId: opts.taskId,
    requestId: opts.requestId,
  };
  if (opts.mode === "DRY_RUN") {
    return { ok: true, path: dst.abs, change, dryRun: true };
  }
  await fs.mkdir(path.dirname(dst.abs), { recursive: true });
  await fs.rename(src.abs, dst.abs);
  return { ok: true, path: dst.abs, change, dryRun: false };
}
