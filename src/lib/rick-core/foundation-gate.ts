/**
 * Foundation acceptance gate — Phase 10+ stays blocked until Michael accepts.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { RickError } from "@/lib/rick-core/errors";

export type FoundationGate = {
  version: 1;
  accepted: boolean;
  acceptedAt?: string;
  acceptedBy?: string;
  note?: string;
  blockedPhases: number[];
};

const GATE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "foundation-gate.json",
);

const DEFAULT_GATE: FoundationGate = {
  version: 1,
  accepted: false,
  note: "Awaiting Michael accept foundation before Phase 10+",
  blockedPhases: [10, 11, 12, 13, 14, 15],
};

export async function readFoundationGate(): Promise<FoundationGate> {
  try {
    const raw = await fs.readFile(GATE_PATH, "utf8");
    const parsed = JSON.parse(raw) as FoundationGate;
    return {
      ...DEFAULT_GATE,
      ...parsed,
      version: 1,
      // Empty array means "none blocked" after accept — do not fall back to defaults.
      blockedPhases: Array.isArray(parsed.blockedPhases)
        ? parsed.blockedPhases
        : DEFAULT_GATE.blockedPhases,
    };
  } catch {
    return { ...DEFAULT_GATE };
  }
}

export async function writeFoundationGate(
  gate: FoundationGate,
): Promise<FoundationGate> {
  await fs.mkdir(path.dirname(GATE_PATH), { recursive: true });
  await fs.writeFile(GATE_PATH, `${JSON.stringify(gate, null, 2)}\n`, "utf8");
  return gate;
}

export async function isFoundationAccepted(): Promise<boolean> {
  const gate = await readFoundationGate();
  return gate.accepted === true;
}

export async function assertPhaseAllowed(phase: number): Promise<void> {
  const gate = await readFoundationGate();
  if (gate.accepted) return;
  if (gate.blockedPhases.includes(phase)) {
    throw new RickError(
      "PHASE_GATED",
      `Phase ${phase} is blocked until Michael accepts foundation (see rick/FOUNDATION-ACCEPTANCE.md).`,
      { phase, accepted: false },
    );
  }
}

/** Machine helper used when Michael says "accept foundation". */
export async function acceptFoundation(opts?: {
  by?: string;
  note?: string;
}): Promise<FoundationGate> {
  return writeFoundationGate({
    version: 1,
    accepted: true,
    acceptedAt: new Date().toISOString(),
    acceptedBy: opts?.by ?? "michael",
    note: opts?.note ?? "Foundation Phases 0–9 accepted",
    blockedPhases: [],
  });
}
