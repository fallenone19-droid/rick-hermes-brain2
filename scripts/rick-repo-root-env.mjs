// Import first: pins RICK_REPO_ROOT to this checkout before any module computes a path.
import path from "node:path";
import { fileURLToPath } from "node:url";

if (!process.env.RICK_REPO_ROOT) {
  process.env.RICK_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
}
