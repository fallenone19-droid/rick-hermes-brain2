import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

export function loadEnvFile(filePath = path.join(ROOT, ".env")) {
  if (!existsSync(filePath)) return;
  for (const line of readFileSync(filePath, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

export function appRoot() {
  return ROOT;
}

export function dataDir() {
  if (process.env.CONTROL_CENTER_DATA_DIR) {
    return path.resolve(process.env.CONTROL_CENTER_DATA_DIR);
  }
  return path.join(ROOT, "data");
}

export function rickRoot() {
  if (process.env.RICK_ROOT) return path.resolve(process.env.RICK_ROOT);
  return path.resolve(ROOT, "..");
}
