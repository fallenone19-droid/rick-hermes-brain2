/**
 * Read the Windows keepalive status file. Whitelist fields only.
 * Never returns credential values.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

export function keepaliveStatusPath(env = process.env) {
  const base = env.LOCALAPPDATA || "/mnt/c/Users/falle/AppData/Local";
  return path.join(base, "hermes", "control-center-keepalive", "STATUS.json");
}

export function readKeepaliveStatus(filePath, env = process.env) {
  const statusPath = filePath || keepaliveStatusPath(env);
  const empty = {
    installed: false,
    listening: false,
    host: "127.0.0.1",
    port: 8788,
    task: "",
    updatedAt: "",
    ollamaCredential: "UNKNOWN",
    path: statusPath,
  };
  try {
    const raw = readFileSync(statusPath, "utf8").replace(/^\uFEFF/, "");
    const parsed = JSON.parse(raw);
    const credential =
      parsed && parsed.ollamaCredential === "PRESENT" ? "PRESENT" : "MISSING";
    return {
      installed: true,
      listening: Boolean(parsed && parsed.listening),
      host: parsed && parsed.host === "0.0.0.0" ? "0.0.0.0" : "127.0.0.1",
      port: 8788,
      task: String((parsed && parsed.task) || ""),
      updatedAt: String((parsed && parsed.updatedAt) || ""),
      ollamaCredential: credential,
      path: statusPath,
    };
  } catch {
    return empty;
  }
}
