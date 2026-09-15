import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { normalizeRelPath, patchWeakensProtections } from "./scope";
import type { PatchResult, PlannedFileEdit, PrecisePatchOp } from "./types";

function applyOp(source: string, op: PrecisePatchOp, rel: string): string {
  if (op.type === "create") {
    if (source.length > 0) {
      throw new Error(`create refused — ${rel} already has content`);
    }
    return op.content || "";
  }
  if (!op.anchor) throw new Error(`missing anchor for ${op.type} on ${rel}`);
  const matches = source.split(op.anchor).length - 1;
  if (matches !== 1) {
    throw new Error(
      `anchor must match exactly once in ${rel} (matches=${matches})`,
    );
  }
  if (op.type === "replace") {
    return source.replace(op.anchor, op.replacement ?? "");
  }
  if (op.type === "insert_after") {
    return source.replace(op.anchor, `${op.anchor}${op.replacement ?? ""}`);
  }
  throw new Error(`unsupported op ${op.type}`);
}

export function applyPreciseEdits(opts: {
  root: string;
  edits: PlannedFileEdit[];
}): PatchResult[] {
  const results: PatchResult[] = [];
  for (const edit of opts.edits) {
    const rel = normalizeRelPath(edit.path);
    const abs = path.join(opts.root, rel);
    try {
      const exists = existsSync(abs);
      const before = exists ? readFileSync(abs, "utf8") : "";
      let next = before;
      if (!exists && !edit.ops.some((o) => o.type === "create")) {
        throw new Error(`file missing and no create op: ${rel}`);
      }
      if (!exists) {
        mkdirSync(path.dirname(abs), { recursive: true });
      }
      for (const op of edit.ops) {
        next = applyOp(next, op, rel);
      }
      if (patchWeakensProtections(next)) {
        throw new Error("patch would weaken BUSINESS_OPERATIONS_GATE or protections");
      }
      writeFileSync(abs, next, "utf8");
      results.push({
        path: rel,
        ok: true,
        detail: exists ? "updated" : "created",
        bytesBefore: Buffer.byteLength(before),
        bytesAfter: Buffer.byteLength(next),
      });
    } catch (e) {
      results.push({
        path: rel,
        ok: false,
        detail: e instanceof Error ? e.message : String(e),
        bytesBefore: 0,
        bytesAfter: 0,
      });
    }
  }
  return results;
}
