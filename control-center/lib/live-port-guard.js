import os from "node:os";
import path from "node:path";

export const LIVE_PORT = 8788;

/**
 * Port 8788 belongs to the real Command Center only. A test run or a throw-away server (data folder under the temp
 * directory, or RICK_TEST_RUN=1 set by the test wrapper) must never bind it, and a server that forgets to set PORT must
 * not fall back to it. Returns the reason to refuse, or "" when this process may use the port.
 */
export function livePortRefusal(env = process.env, tmpRoots = [os.tmpdir(), "/tmp"]) {
  const port = Number(env.PORT || LIVE_PORT);
  if (port !== LIVE_PORT) return "";
  if (env.RICK_TEST_RUN === "1") return "RICK_TEST_RUN=1 (a test run)";
  const dir = env.CONTROL_CENTER_DATA_DIR ? path.resolve(env.CONTROL_CENTER_DATA_DIR) : "";
  if (dir && tmpRoots.some((r) => dir === r || dir.startsWith(path.resolve(r) + path.sep))) return `data folder ${dir} is a temp folder`;
  return "";
}

export function assertNotLivePort(env = process.env) {
  const why = livePortRefusal(env);
  if (why) {
    console.error(`Refusing to start on port ${LIVE_PORT}: ${why}. Port ${LIVE_PORT} is for the real Command Center only. Set PORT to another number.`);
    process.exit(3);
  }
}
