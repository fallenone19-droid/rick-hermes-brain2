/**
 * Shadow review (Michael, 2026-10-20): while Ollama is the first Supervisor, for the first 10 reviews OpenAI is ALSO asked the same question, with no effect on anything,
 * and the two answers are written side by side, so Michael can see whether Ollama reviews as well as OpenAI did. The answer that counts is always the primary's.
 * Records: <hermes>/rick-health/supervisor-shadow.jsonl. Switch: RICK_SUPERVISOR_SHADOW.json {"enabled": false, "limit": 10}. Nothing here can throw into a review.
 */
import fs from "node:fs";
import path from "node:path";
import { validateSupervisorDecision } from "./decision-validator";
import { isJsonObject, providerConfigured, type ProviderDeps } from "./supervisor-providers";
import type { SupervisorReviewResult } from "./types";

export const DEFAULT_SHADOW_LIMIT = 10;
export const SHADOW_TIMEOUT_MS = 30_000;

export type ShadowConfig = { enabled: boolean; limit: number };
export type ShadowRecord = {
  at: string;
  stageId: string;
  diffHash: string;
  primary: { provider: string; model: string; decision: string; severity: string };
  shadow: { provider: "openai"; model: string; decision: string | null; severity: string | null; status: string };
  /** true/false when both answered; null when the shadow could not answer (it is not a disagreement). */
  agree: boolean | null;
  note: string;
};

const files = (hermesHome: string) => ({ config: path.join(hermesHome, "RICK_SUPERVISOR_SHADOW.json"), log: path.join(hermesHome, "rick-health", "supervisor-shadow.jsonl"), reported: path.join(hermesHome, "rick-health", "supervisor-shadow-reported.json") });
const read = (file: string): string | null => { try { return fs.readFileSync(file, "utf8"); } catch { return null; } };

/** On by default for 10 reviews; a missing or damaged file means the defaults. */
export function parseShadowConfig(text: string | null): ShadowConfig {
  const base = { enabled: true, limit: DEFAULT_SHADOW_LIMIT };
  if (!text) return base;
  try {
    const raw = JSON.parse(text.replace(/^﻿/, "")) as { enabled?: unknown; limit?: unknown };
    const limit = Number(raw.limit);
    return { enabled: raw.enabled !== false, limit: Number.isInteger(limit) && limit >= 0 && limit <= 1000 ? limit : DEFAULT_SHADOW_LIMIT };
  } catch {
    return base;
  }
}

export function readShadowRecords(hermesHome: string): ShadowRecord[] {
  const text = read(files(hermesHome).log);
  if (!text) return [];
  const out: ShadowRecord[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line) as ShadowRecord);
    } catch {
      /* a damaged line is skipped, never counted */
    }
  }
  return out;
}

/**
 * Asks OpenAI the same question as the primary and writes the two answers side by side. Only runs when the primary was Ollama, the switch is on, fewer than `limit` records exist and
 * OpenAI is set up. Never throws and never changes `primary`.
 */
export async function runShadowReview(opts: {
  hermesHome: string | undefined;
  primary: SupervisorReviewResult;
  messages: Array<{ role: "system" | "user"; content: string }>;
  openaiModel: string;
  diffHash: string;
  deps: Pick<ProviderDeps, "openai">;
  configured?: () => boolean;
  now?: Date;
}): Promise<ShadowRecord | null> {
  try {
    if (!opts.hermesHome || opts.primary.provider !== "ollama") return null;
    const f = files(opts.hermesHome);
    const cfg = parseShadowConfig(read(f.config));
    if (!cfg.enabled || readShadowRecords(opts.hermesHome).length >= cfg.limit) return null;
    if (!(opts.configured ?? (() => providerConfigured("openai")))()) return null;
    let decision: string | null = null;
    let severity: string | null = null;
    let status = "OK";
    let model = opts.openaiModel;
    try {
      const r = await opts.deps.openai({ messages: opts.messages, model: opts.openaiModel, temperature: 0, timeoutMs: SHADOW_TIMEOUT_MS });
      status = r.status;
      model = r.model || model;
      if (r.ok && r.content && isJsonObject(r.content)) {
        const v = validateSupervisorDecision({ stageId: opts.primary.stageId, reviewedDiffHash: opts.diffHash, raw: JSON.parse(r.content), provider: "openai", model });
        decision = v.ok ? v.result.decision : "INVALID";
        severity = v.ok ? v.result.severity : null;
      } else status = r.ok ? "NOT_JSON" : r.status;
    } catch (e) {
      status = `ERROR ${(e instanceof Error ? e.message : String(e)).slice(0, 60)}`;
    }
    const answered = decision !== null;
    const rec: ShadowRecord = {
      at: (opts.now ?? new Date()).toISOString(),
      stageId: opts.primary.stageId,
      diffHash: opts.diffHash,
      primary: { provider: opts.primary.provider, model: opts.primary.model, decision: opts.primary.decision, severity: opts.primary.severity },
      shadow: { provider: "openai", model, decision, severity, status },
      agree: answered ? decision === opts.primary.decision : null,
      note: answered ? (decision === opts.primary.decision ? "same decision" : `Ollama said ${opts.primary.decision}, OpenAI said ${decision}`) : `OpenAI did not answer (${status})`,
    };
    fs.mkdirSync(path.dirname(f.log), { recursive: true });
    fs.appendFileSync(f.log, `${JSON.stringify(rec)}\n`, "utf8");
    return rec;
  } catch {
    return null;
  }
}

/** New shadow results for the doctor log, each said once: every disagreement as one line, and one summary line when the limit is reached. Marks them reported. */
export function shadowReport(opts: { hermesHome: string }): string[] {
  const f = files(opts.hermesHome);
  const records = readShadowRecords(opts.hermesHome);
  let done = 0;
  try { done = Number((JSON.parse(read(f.reported) ?? "{}") as { count?: number }).count) || 0; } catch { done = 0; }
  if (records.length <= done) return [];
  const cfg = parseShadowConfig(read(f.config));
  const lines: string[] = [];
  records.slice(done).forEach((r, i) => {
    const n = done + i + 1;
    if (r.agree === false) lines.push(`Supervisor shadow check ${n} of ${cfg.limit}: the two reviewers DISAGREE on ${r.stageId} (Ollama ${r.primary.decision} / ${r.primary.severity}, OpenAI ${r.shadow.decision} / ${r.shadow.severity}).`);
    else if (r.agree === null) lines.push(`Supervisor shadow check ${n} of ${cfg.limit}: OpenAI gave no answer for ${r.stageId} (${r.shadow.status}); not counted as a disagreement.`);
  });
  if (records.length >= cfg.limit && done < cfg.limit) {
    const compared = records.filter((r) => r.agree !== null);
    const dis = compared.filter((r) => r.agree === false).length;
    lines.push(`Supervisor shadow check finished: ${records.length} reviews, ${compared.length} compared, ${dis} disagreed (${records.length - compared.length} without an OpenAI answer). Details: rick-health/supervisor-shadow.jsonl.`);
  }
  fs.writeFileSync(f.reported, `${JSON.stringify({ count: records.length })}\n`, "utf8");
  return lines;
}
