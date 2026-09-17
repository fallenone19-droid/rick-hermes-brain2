/**
 * Path guards — reject traversal / symlink escape from allowed roots.
 */
import fs from "node:fs";
import path from "node:path";

export function assertWithinRoot(
  root: string,
  candidate: string,
): { ok: true; resolved: string } | { ok: false; reason: string } {
  const rootResolved = path.resolve(root);
  let resolved = path.resolve(root, candidate);
  try {
    if (fs.existsSync(resolved)) {
      resolved = fs.realpathSync(resolved);
    }
  } catch {
    return { ok: false, reason: "symlink_or_realpath_failed" };
  }
  const rootReal = fs.existsSync(rootResolved)
    ? fs.realpathSync(rootResolved)
    : rootResolved;
  if (
    resolved !== rootReal &&
    !resolved.startsWith(rootReal + path.sep) &&
    !resolved.startsWith(rootReal + "/")
  ) {
    return { ok: false, reason: "path_traversal_or_escape" };
  }
  return { ok: true, resolved };
}

export function rejectPathTraversal(input: string): boolean {
  return (
    input.includes("..") ||
    input.includes("\0") ||
    path.isAbsolute(input) === false && input.startsWith("~")
  );
}
