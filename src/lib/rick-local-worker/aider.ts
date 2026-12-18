/**
 * The second agent of the pilot: Aider (Apache-2.0, already in the toolkit), in the same box with the same walls as mini-swe-agent. It edits files by asking the
 * model for edit blocks instead of running shell commands, which may suit a small model better. Compared with mini-swe-agent on the same tasks before anything is wired in.
 */
import fs from "node:fs";
import path from "node:path";
import { buildAiderArgs } from "../rick-toolkit/code";
import type { AgentRunner } from "./agent";
import { runAgentWithRelay } from "./agent";
import type { LocalWorkerConfig } from "./config";

/** Ollama's default context is small; Aider needs room for the repo map and the files. GPT-OSS thinks first, so its effort is set low. */
export function aiderModelSettings(cfg: Pick<LocalWorkerConfig, "model" | "reasoningEffort">): string {
  return [`- name: ${cfg.model}`, "  extra_params:", "    num_ctx: 32768", `    think: ${cfg.reasoningEffort}`, ""].join("\n");
}

export function aiderArgs(
  cfg: Pick<LocalWorkerConfig, "model">,
  o: { venvDir: string; messageFile: string; settingsFile: string; testCmd?: string; extraArgs?: string[] },
): string[] {
  // the toolkit's safe defaults (no analytics, no update check, no auto-commits, no .gitignore edits), then what an unattended run in the box needs
  const base = buildAiderArgs({ model: cfg.model, dryRun: false });
  return [
    path.join(o.venvDir, "bin", "aider"), ...base,
    // "yes to everything" is acceptable only here: the box has no keys, no network, no home folder, and the patch is checked before anything leaves it
    "--yes-always", "--no-stream", "--no-suggest-shell-commands", "--no-detect-urls",
    "--map-tokens", "1024", "--model-settings-file", o.settingsFile, "--message-file", o.messageFile,
    ...(o.testCmd ? ["--test-cmd", o.testCmd, "--auto-test"] : []),
    ...(o.extraArgs ?? []),
  ];
}

/** What Aider gets in its environment besides the box's own: the model address (the in-box relay) and no analytics or update check. Never a key. */
export function aiderEnv(boxApiBase: string): Record<string, string> {
  return { OLLAMA_API_BASE: boxApiBase, AIDER_ANALYTICS: "false", AIDER_CHECK_UPDATE: "false" };
}

export function aiderAgentRunner(cfg: LocalWorkerConfig, o: { venvDir: string; roBinds?: string[]; testCmd?: string }): AgentRunner {
  return async (req) => {
    const t0 = Date.now();
    fs.mkdirSync(req.homeDir, { recursive: true });
    const messageFile = path.join(req.homeDir, "task.txt");
    const settingsFile = path.join(req.homeDir, "model-settings.yml");
    fs.writeFileSync(messageFile, req.task, "utf8");
    fs.writeFileSync(settingsFile, aiderModelSettings(cfg), "utf8");
    const r = await runAgentWithRelay(cfg, {
      venvDir: o.venvDir, roBinds: o.roBinds, req,
      build: (base) => ({
        argv: aiderArgs(cfg, { venvDir: o.venvDir, messageFile, settingsFile, testCmd: o.testCmd }),
        env: aiderEnv(base),
      }),
    });
    return { exitCode: r.exitCode, timedOut: r.timedOut, tail: r.out.slice(-1500), output: r.out, apiCalls: null, seconds: Math.round((Date.now() - t0) / 1000), trajectory: null };
  };
}
