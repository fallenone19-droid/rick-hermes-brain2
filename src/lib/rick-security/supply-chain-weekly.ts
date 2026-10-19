/**
 * The weekly supply-chain scan inside the doctor: once a week OSV is asked about every pinned dependency in the checkout; a package that is malicious or has a high or critical
 * vulnerability becomes a roadmap task (not queued twice); the result is stamped so the morning summary and the next pass know. A scan that could not be made is NOT stamped as done:
 * it is retried, at most once an hour, and says so in the log.
 */
import fs from "node:fs";
import path from "node:path";
import { fixTasks, weeklyScan, type OsvBatch } from "./supply-chain";
import { readManifests } from "./supply-chain-fs";
import { makeIo } from "./supply-chain-io";

const WEEK_MS = 7 * 24 * 3_600_000;
const RETRY_MS = 3_600_000;

export type WeeklyStamp = { at: string; attemptAt: string; ok: boolean; checked: number; findings: number; needAction: number; queued: number; error?: string };

export async function runWeeklySupplyChainScanIfDue(opts: {
  hermesHome: string;
  repoDir: string;
  now?: Date;
  osv?: OsvBatch;
  /** adds a roadmap task; returns false when it was refused. Default: the Command Center's inbox. */
  addTask?: (t: { title: string; description: string }) => Promise<boolean> | boolean;
  existingTitles?: () => string[];
}): Promise<string | null> {
  const now = opts.now ?? new Date();
  const file = path.join(opts.hermesHome, "rick-loop-doctor", "supply-chain-last.json");
  let last: WeeklyStamp | null = null;
  try {
    last = JSON.parse(fs.readFileSync(file, "utf8")) as WeeklyStamp;
  } catch {
    last = null;
  }
  if (last) {
    if (last.ok && now.getTime() - Date.parse(last.at) < WEEK_MS) return null;
    if (!last.ok && now.getTime() - Date.parse(last.attemptAt) < RETRY_MS) return null;
  }
  const write = (s: WeeklyStamp) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(s, null, 1)}\n`, "utf8");
  };
  try {
    const { manifests } = readManifests(opts.repoDir);
    const deps = manifests.flatMap((m) => m.deps).filter((d) => d.section !== "peerDependencies");
    const scan = await weeklyScan(deps, opts.osv ?? makeIo({ timeoutMs: 15_000 }).osv);
    const tasks = fixTasks(scan.findings);
    let queued = 0;
    if (tasks.length) {
      const order = await import("../../../control-center/lib/roadmap-order.js");
      const env = { ...process.env, HERMES_HOME: opts.hermesHome } as NodeJS.ProcessEnv;
      const existing = new Set(opts.existingTitles ? opts.existingTitles() : (order.readInbox(env) as Array<{ title?: string }>).map((e) => String(e.title)));
      for (const t of tasks) {
        if (existing.has(t.title)) continue;
        const ok = opts.addTask ? await opts.addTask(t) : (order.addInboxEntry({ title: t.title, description: t.description }, env) as { ok: boolean }).ok;
        if (!ok) throw new Error(`could not queue "${t.title}"`);
        queued += 1;
      }
    }
    write({ at: now.toISOString(), attemptAt: now.toISOString(), ok: true, checked: scan.checked, findings: scan.findings.length, needAction: tasks.length, queued });
    return `Weekly supply-chain scan: ${scan.checked} pinned dependencies checked, ${scan.findings.length} with known problems, ${tasks.length} need action${queued ? `, ${queued} queued as roadmap tasks` : ""}.`;
  } catch (error) {
    const message = (error instanceof Error ? error.message : String(error)).slice(0, 120);
    write({ at: last?.at ?? "", attemptAt: now.toISOString(), ok: false, checked: 0, findings: 0, needAction: 0, queued: 0, error: message });
    return `Weekly supply-chain scan could not run (${message}); it is tried again within the hour.`;
  }
}
