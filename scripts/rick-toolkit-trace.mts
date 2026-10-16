#!/usr/bin/env npx tsx
/**
 * Append one redacted event to %HERMES_HOME%/rick-toolkit/trace/YYYY-MM-DD.jsonl (rick-trace).
 * The loop will call this per job once a loop PR wires it in (core loop: RED gate). Safe to run by hand.
 *
 * Usage: npx tsx scripts/rick-toolkit-trace.mts --job wj_123 --event started [--detail key=value]... [--hermes /path]
 */
import path from "node:path";
import { trace } from "../src/lib/rick-toolkit/trace";

function all(name: string): string[] {
  const out: string[] = [];
  process.argv.forEach((a, i) => {
    if (a === name && process.argv[i + 1]) out.push(process.argv[i + 1]);
  });
  return out;
}
const one = (name: string) => all(name)[0] ?? null;
function defaultHermesHome(): string {
  if (process.env.HERMES_HOME?.trim()) return path.resolve(process.env.HERMES_HOME.trim());
  if (process.env.LOCALAPPDATA?.trim()) return path.join(process.env.LOCALAPPDATA.trim(), "hermes");
  return "/mnt/c/Users/falle/AppData/Local/hermes";
}

const job = one("--job");
const event = one("--event");
if (!job || !event) {
  console.error("usage: --job <id> --event <name> [--detail key=value]...");
  process.exit(2);
}
const detail: Record<string, string> = {};
for (const kv of all("--detail")) {
  const i = kv.indexOf("=");
  if (i > 0) detail[kv.slice(0, i)] = kv.slice(i + 1);
}
const rec = trace({ jobId: job, event, ...(Object.keys(detail).length ? { detail } : {}) }, { hermesHome: path.resolve(one("--hermes") || defaultHermesHome()) });
console.log(`RICK_TRACE_OK ${rec.ts} ${rec.jobId} ${rec.event}`);
