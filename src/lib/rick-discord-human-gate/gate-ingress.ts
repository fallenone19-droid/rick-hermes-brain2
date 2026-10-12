/**
 * Exact-byte gate ingress: cloud/artifact → allowlisted
 * `.hermes/development/discord-human-gates/<gate_id>.json`
 * Provenance strict — does not widen allowlist; does not mint; does not
 * write runtime store directly (materializer owns that).
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import { DISCORD_HUMAN_GATE_SCHEMA } from "./types";
import { rickRepoRoot } from "../rick-repo-root";

export type GateIngressResult = {
  ok: boolean;
  reason: string;
  sourcePath?: string;
  destPath?: string;
  sourceSha256?: string;
  destSha256?: string;
  markers: Record<string, string>;
};

function sha256File(p: string): string {
  const buf = fs.readFileSync(p);
  return createHash("sha256").update(buf).digest("hex");
}

function allowlistedDest(gateId: string, repoRoot: string): string {
  return path.join(
    repoRoot,
    ".hermes",
    "development",
    "discord-human-gates",
    `${gateId}.json`,
  );
}

/**
 * Transfer exact gate bytes into allowlisted ingress path.
 * Requires expectedSha256 match — refuse silent mutation.
 */
export function ingressExactGateBytes(opts: {
  gateId: string;
  sourcePath: string;
  expectedSha256: string;
  repoRoot?: string;
}): GateIngressResult {
  const markers: Record<string, string> = {
    ALLOWLIST_WIDENED: "NO",
    RUNTIME_STORE_BYPASS: "NO",
    REMINT: "NO",
  };
  if (!/^dhg_[a-f0-9]+$/.test(opts.gateId)) {
    return { ok: false, reason: "GATE_ID_MALFORMED", markers };
  }
  if (!fs.existsSync(opts.sourcePath)) {
    return {
      ok: false,
      reason: "SOURCE_MISSING",
      sourcePath: opts.sourcePath,
      markers: { ...markers, SOURCE_PRESENT: "NO" },
    };
  }
  const sourceSha = sha256File(opts.sourcePath);
  markers.SOURCE_PRESENT = "YES";
  markers.SOURCE_SHA256_MATCH =
    sourceSha === opts.expectedSha256.toLowerCase() ? "PASS" : "FAIL";
  if (sourceSha !== opts.expectedSha256.toLowerCase()) {
    return {
      ok: false,
      reason: "SOURCE_SHA256_MISMATCH",
      sourcePath: opts.sourcePath,
      sourceSha256: sourceSha,
      markers,
    };
  }
  let raw = fs.readFileSync(opts.sourcePath, "utf8");
  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {
      ok: false,
      reason: "SOURCE_JSON_INVALID",
      sourcePath: opts.sourcePath,
      sourceSha256: sourceSha,
      markers: { ...markers, SOURCE_SCHEMA: "FAIL" },
    };
  }
  if (String(parsed.kind) !== DISCORD_HUMAN_GATE_SCHEMA) {
    return {
      ok: false,
      reason: "SOURCE_SCHEMA_INVALID",
      sourcePath: opts.sourcePath,
      sourceSha256: sourceSha,
      markers: { ...markers, SOURCE_SCHEMA: "FAIL" },
    };
  }
  if (String(parsed.gate_id) !== opts.gateId) {
    return {
      ok: false,
      reason: "SOURCE_GATE_ID_MISMATCH",
      sourcePath: opts.sourcePath,
      sourceSha256: sourceSha,
      markers: { ...markers, SOURCE_GATE_ID_MATCH: "FAIL" },
    };
  }
  markers.SOURCE_SCHEMA = "PASS";
  markers.SOURCE_GATE_ID_MATCH = "PASS";

  const repoRoot = opts.repoRoot || rickRepoRoot();
  const dest = allowlistedDest(opts.gateId, repoRoot);
  fs.mkdirSync(path.dirname(dest), { recursive: true });

  if (fs.existsSync(dest)) {
    const destSha = sha256File(dest);
    if (destSha === sourceSha) {
      return {
        ok: true,
        reason: "ALREADY_PRESENT_HASH_MATCH",
        sourcePath: opts.sourcePath,
        destPath: dest,
        sourceSha256: sourceSha,
        destSha256: destSha,
        markers: {
          ...markers,
          DEST_ALREADY_PRESENT: "YES",
          DEST_SHA256_MATCH: "PASS",
          INGRESS: "PASS",
        },
      };
    }
    return {
      ok: false,
      reason: "DEST_EXISTS_DIFFERENT_HASH",
      sourcePath: opts.sourcePath,
      destPath: dest,
      sourceSha256: sourceSha,
      destSha256: destSha,
      markers: {
        ...markers,
        DEST_ALREADY_PRESENT: "YES",
        DEST_SHA256_MATCH: "FAIL",
      },
    };
  }

  // Write exact canonical JSON (parsed+restringified would change hash — write raw bytes)
  const tmp = `${dest}.tmp.${process.pid}.${Date.now().toString(36)}`;
  fs.writeFileSync(tmp, fs.readFileSync(opts.sourcePath));
  fs.renameSync(tmp, dest);
  const destSha = sha256File(dest);
  if (destSha !== sourceSha) {
    try {
      fs.unlinkSync(dest);
    } catch {
      /* ignore */
    }
    return {
      ok: false,
      reason: "DEST_SHA256_MISMATCH_AFTER_WRITE",
      sourcePath: opts.sourcePath,
      destPath: dest,
      sourceSha256: sourceSha,
      destSha256: destSha,
      markers: { ...markers, INGRESS: "FAIL" },
    };
  }
  return {
    ok: true,
    reason: "INGRESSED",
    sourcePath: opts.sourcePath,
    destPath: dest,
    sourceSha256: sourceSha,
    destSha256: destSha,
    markers: {
      ...markers,
      DEST_SHA256_MATCH: "PASS",
      INGRESS: "PASS",
      FUTURE_GATES_MUST_USE_ALLOWLISTED_MINT_PATH: "YES",
    },
  };
}

/**
 * Ensure newly minted gates land in allowlisted store (not /opt/cursor/artifacts alone).
 * Call after createDurableHumanGate when RICK_DISCORD_HUMAN_GATE_DIR was overridden.
 */
export async function assertGateInAllowlistedIngress(opts: {
  gateId: string;
  repoRoot?: string;
}): Promise<{ ok: boolean; path: string | null; reason: string }> {
  const repoRoot = opts.repoRoot || rickRepoRoot();
  const dest = allowlistedDest(opts.gateId, repoRoot);
  if (fs.existsSync(dest)) {
    return { ok: true, path: dest, reason: "PRESENT" };
  }
  return {
    ok: false,
    path: null,
    reason: "GATE_NOT_IN_ALLOWLISTED_INGRESS",
  };
}

/** Helper re-export for callers that already have a gate object. */
export async function writeGateObjectToAllowlistedIngress(opts: {
  gate: Record<string, unknown>;
  repoRoot?: string;
}): Promise<GateIngressResult> {
  const gateId = String(opts.gate.gate_id || "");
  const repoRoot = opts.repoRoot || rickRepoRoot();
  const dest = allowlistedDest(gateId, repoRoot);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  await writeAtomicJson(dest, opts.gate);
  const destSha = sha256File(dest);
  return {
    ok: true,
    reason: "WRITTEN_OBJECT",
    destPath: dest,
    destSha256: destSha,
    markers: {
      ALLOWLIST_WIDENED: "NO",
      RUNTIME_STORE_BYPASS: "NO",
      REMINT: "NO",
      INGRESS: "PASS",
    },
  };
}
