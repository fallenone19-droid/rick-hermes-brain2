/**
 * Pure read-only node identity inspector.
 *
 * LIVE path: READ_EXISTING_IDENTITY only.
 * Must NEVER call loadOrCreateNodeIdentity() — that may create/mutate state.
 * Fixture identity creation is isolated to fixture-transport / fixtures modules.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { ReadExistingIdentityResult } from "./types";

export const NODE_IDENTITY_RELATIVE_PATH = path.join(
  ".hermes",
  "memory",
  "rick-node-identity.json",
);

export function nodeIdentityAbsolutePath(cwd = process.cwd()): string {
  return path.join(cwd, NODE_IDENTITY_RELATIVE_PATH);
}

/**
 * Read existing identity file if present. Never creates or mutates.
 */
export async function readExistingNodeIdentity(
  cwd = process.cwd(),
): Promise<ReadExistingIdentityResult> {
  const pathChecked = nodeIdentityAbsolutePath(cwd);
  try {
    const raw = await fs.readFile(pathChecked, "utf8");
    const parsed = JSON.parse(raw) as {
      nodeId?: string;
      role?: string;
      label?: string;
      createdAt?: string;
      hostFingerprint?: string;
    };
    if (
      typeof parsed.nodeId === "string" &&
      typeof parsed.role === "string" &&
      typeof parsed.hostFingerprint === "string"
    ) {
      return {
        mode: "READ_EXISTING_IDENTITY",
        status: "FOUND",
        identity: {
          nodeId: parsed.nodeId,
          role: parsed.role,
          label: typeof parsed.label === "string" ? parsed.label : parsed.role,
          createdAt:
            typeof parsed.createdAt === "string"
              ? parsed.createdAt
              : "UNKNOWN",
          hostFingerprint: parsed.hostFingerprint,
        },
        createdOrMutated: false,
        pathChecked,
      };
    }
    return {
      mode: "READ_EXISTING_IDENTITY",
      status: "UNKNOWN",
      identity: null,
      createdOrMutated: false,
      pathChecked,
    };
  } catch (err) {
    const code =
      err && typeof err === "object" && "code" in err
        ? String((err as { code: unknown }).code)
        : "";
    if (code === "ENOENT") {
      return {
        mode: "READ_EXISTING_IDENTITY",
        status: "NOT_CONFIGURED",
        identity: null,
        createdOrMutated: false,
        pathChecked,
      };
    }
    return {
      mode: "READ_EXISTING_IDENTITY",
      status: "EXTERNAL_VERIFICATION_REQUIRED",
      identity: null,
      createdOrMutated: false,
      pathChecked,
    };
  }
}

/**
 * Live fingerprint label is a local durable label — never a remote peer credential.
 */
export function fingerprintCannotCertifyRemotePeer(
  localFingerprint: string | null | undefined,
  claimedRemoteNodeId: string | null | undefined,
): true {
  void localFingerprint;
  void claimedRemoteNodeId;
  return true;
}

/** Explicit: CREATE_IDENTITY is not authorized on CL-B live/read-only path. */
export function createIdentityAuthorizedOnLivePath(): false {
  return false;
}
