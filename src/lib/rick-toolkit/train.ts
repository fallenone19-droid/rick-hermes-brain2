import path from "node:path";
import { detectGpu, isEngineInstalled, loadToolkitConfig } from "./registry";

export type TrainJobSpec = {
  capability: "rick-train";
  engine: string;
  method: "lora";
  baseModel: string;
  datasetPath: string;
  outDir: string;
  epochs: number;
  loraRank: number;
  learningRate: number;
};

/** Folders the license rule keeps out of Rick: Unsloth's AGPL studio/ app and Axolotl's Community-License integrations/. */
const EXCLUDED_PATH = /(^|[\\/])(unsloth[\\/]studio|studio[\\/]LICENSE\.AGPL|axolotl[\\/]integrations|src[\\/]axolotl[\\/]integrations|langfuse[\\/].*[\\/]?ee)([\\/]|$)/i;

export function assertNotExcludedPath(p: string): void {
  if (EXCLUDED_PATH.test(p)) throw new Error(`rick_train_excluded_folder:${p}`);
}

/**
 * Build and validate a LoRA fine-tune job spec. Pure: nothing runs. The base model must be on the allowlist
 * (Apache-2.0 weights checked separately), the dataset must be a .jsonl, and the output must stay under `outRoot`.
 */
export function planTrainJob(opts: {
  baseModel: string;
  datasetPath: string;
  outDir: string;
  outRoot: string;
  repoRoot?: string;
  engine?: string;
  epochs?: number;
  loraRank?: number;
  learningRate?: number;
}): TrainJobSpec {
  const cap = loadToolkitConfig(opts.repoRoot).capabilities["rick-train"];
  if (!cap) throw new Error("rick_train_not_configured");
  const engine = opts.engine ?? cap.engine;
  const e = cap.engines[engine];
  if (!e) throw new Error(`rick_train_engine_not_configured:${engine}`);
  if (e.blocked) throw new Error(`rick_train_license_blocked:${engine}`);
  const allowed = (cap.settings?.allowedBaseModels ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!allowed.includes(opts.baseModel)) throw new Error(`rick_train_base_model_not_allowed:${opts.baseModel}`);
  if (!/\.jsonl$/i.test(opts.datasetPath)) throw new Error("rick_train_dataset_must_be_jsonl");
  assertNotExcludedPath(opts.datasetPath);
  const root = path.resolve(opts.outRoot);
  const out = path.resolve(opts.outDir);
  if (out !== root && !out.startsWith(root + path.sep)) throw new Error("rick_train_out_outside_root");
  const epochs = opts.epochs ?? 2;
  const loraRank = opts.loraRank ?? 16;
  const learningRate = opts.learningRate ?? 2e-4;
  if (!(epochs >= 1 && epochs <= 10) || !(loraRank >= 4 && loraRank <= 128) || !(learningRate > 0 && learningRate <= 1e-3)) throw new Error("rick_train_bad_hyperparameters");
  return { capability: "rick-train", engine, method: "lora", baseModel: opts.baseModel, datasetPath: opts.datasetPath, outDir: out, epochs, loraRank, learningRate };
}

/** Run a planned job. Waits for the 3090 PC; the TRL runner is written there after the dependency tree passes the license scan. */
export function runTrainJob(spec: TrainJobSpec, opts: { repoRoot?: string; mock?: boolean } = {}): { mock: boolean; status: string } {
  if (opts.mock) return { mock: true, status: "planned (mock): nothing was trained" };
  const cap = loadToolkitConfig(opts.repoRoot).capabilities["rick-train"]!;
  const e = cap.engines[spec.engine];
  if (e.blocked) throw new Error(`rick_train_license_blocked:${spec.engine}`);
  if (e.needsGpu && !detectGpu()) throw new Error(`rick_train_waiting_for_gpu:${spec.engine}`);
  if (!isEngineInstalled(e, opts.repoRoot)) throw new Error(`rick_train_engine_not_installed:${spec.engine}`);
  throw new Error("rick_train_runner_not_written: the TRL runner is added on the 3090 PC after its dependency tree passes the license scan");
}
