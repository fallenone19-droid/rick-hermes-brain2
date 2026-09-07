/**
 * Fail-closed security policy load — Stage 5.
 * Corrupt/missing critical policy must not ALLOW_ALL.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { evaluateDestinationSync } from "@/lib/rick-cyber/policy";

const MARKER = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-security-policy-marker.json",
);

export type PolicyLoadResult =
  | { ok: true }
  | { ok: false; reason: string; code: "SECURITY_POLICY_INVALID" };

/**
 * Ensures network policy engine still denies private/metadata.
 * Optional marker file: if present and malformed → fail closed.
 */
export async function assertSecurityPolicyLoadable(): Promise<PolicyLoadResult> {
  try {
    const meta = evaluateDestinationSync(
      "http://169.254.169.254/",
      "UNTRUSTED_WEB_FETCH",
    );
    if (meta.decision !== "DENY") {
      return {
        ok: false,
        code: "SECURITY_POLICY_INVALID",
        reason: "Network policy failed to deny metadata — refuse privileged ops",
      };
    }
  } catch (err) {
    return {
      ok: false,
      code: "SECURITY_POLICY_INVALID",
      reason: `Policy engine threw: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  try {
    const raw = await fs.readFile(MARKER, "utf8");
    try {
      const parsed = JSON.parse(raw) as { version?: number; mode?: string };
      if (parsed.mode === "ALLOW_ALL") {
        return {
          ok: false,
          code: "SECURITY_POLICY_INVALID",
          reason: "Corrupt policy marker mode=ALLOW_ALL — fail closed",
        };
      }
      if (parsed.version == null) {
        return {
          ok: false,
          code: "SECURITY_POLICY_INVALID",
          reason: "Policy marker missing version",
        };
      }
    } catch {
      return {
        ok: false,
        code: "SECURITY_POLICY_INVALID",
        reason: "SECURITY_POLICY_INVALID — marker JSON corrupt",
      };
    }
  } catch {
    // Marker optional — absence is OK
  }

  return { ok: true };
}

/** Test helper: write corrupt marker */
export async function writeCorruptPolicyMarkerForTests(): Promise<void> {
  await fs.mkdir(path.dirname(MARKER), { recursive: true, mode: 0o700 });
  await fs.writeFile(MARKER, "{not-json", "utf8");
}

export async function writeAllowAllPolicyMarkerForTests(): Promise<void> {
  await fs.mkdir(path.dirname(MARKER), { recursive: true, mode: 0o700 });
  await fs.writeFile(
    MARKER,
    `${JSON.stringify({ version: 1, mode: "ALLOW_ALL" })}\n`,
    "utf8",
  );
}

export async function clearPolicyMarkerForTests(): Promise<void> {
  try {
    await fs.unlink(MARKER);
  } catch {
    /* ignore */
  }
}
