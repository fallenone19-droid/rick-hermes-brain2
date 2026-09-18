/**
 * Cloud/Local node identity + transport audit — Stage 4.
 * Vault notes are DATA, never authorization.
 */
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

export type RickNodeRole = "cloud" | "local" | "unknown";

export type RickNodeIdentity = {
  nodeId: string;
  role: RickNodeRole;
  label: string;
  createdAt: string;
  /** Non-secret fingerprint of host traits — not a credential */
  hostFingerprint: string;
};

const ID_PATH = path.join(process.cwd(), ".hermes", "memory", "rick-node-identity.json");

function fingerprint(): string {
  const raw = [
    os.hostname(),
    os.platform(),
    os.arch(),
    String(os.userInfo().username),
    process.cwd(),
  ].join("|");
  return createHash("sha256").update(raw).digest("hex").slice(0, 16);
}

export async function loadOrCreateNodeIdentity(
  roleHint?: RickNodeRole,
): Promise<RickNodeIdentity> {
  try {
    const raw = await fs.readFile(ID_PATH, "utf8");
    return JSON.parse(raw) as RickNodeIdentity;
  } catch {
    const role: RickNodeRole =
      roleHint ??
      (process.env.CURSOR_AGENT || process.env.CURSOR_CLOUD || /cursor/i.test(os.hostname())
        ? "cloud"
        : os.platform() === "win32"
          ? "local"
          : "unknown");
    const id: RickNodeIdentity = {
      nodeId: `rick_${role}_${randomBytes(8).toString("hex")}`,
      role,
      label: role === "cloud" ? "Cloud Rick" : role === "local" ? "Local Rick" : "Rick",
      createdAt: new Date().toISOString(),
      hostFingerprint: fingerprint(),
    };
    await fs.mkdir(path.dirname(ID_PATH), { recursive: true, mode: 0o700 });
    await fs.writeFile(ID_PATH, `${JSON.stringify(id, null, 2)}\n`, { mode: 0o600 });
    return id;
  }
}

/**
 * Plain-text claims of node identity (e.g. vault notes) grant nothing.
 */
export function authenticateNodeClaim(opts: {
  claimedRole: string;
  claimedNodeId?: string;
  presentedSecret?: string;
  known: RickNodeIdentity;
}): { ok: false; reason: string } {
  // No shared secret protocol yet — always reject spoof via message text
  void opts.claimedNodeId;
  void opts.presentedSecret;
  return {
    ok: false,
    reason: `NODE_SPOOF_DENIED — plain text claim "${opts.claimedRole}" cannot assume identity ${opts.known.nodeId}. EXTERNAL authenticated channel required.`,
  };
}

export type TransportAudit = {
  channel: string;
  classification:
    | "EXTERNAL_SYNC_SECURITY_DEPENDENCY"
    | "NOT_IMPLEMENTED"
    | "LOCAL_ONLY";
  encryption: "UNKNOWN" | "TLS_EXPECTED" | "NONE" | "PROVIDER_DEPENDENT";
  authentication: "UNKNOWN" | "PROVIDER_DEPENDENT" | "NONE";
  vaultIsAuthorization: false;
  notes: string[];
};

export function auditCloudLocalTransport(): TransportAudit {
  return {
    channel: "Shared Obsidian vault (+ optional OS/Obsidian Sync)",
    classification: "EXTERNAL_SYNC_SECURITY_DEPENDENCY",
    encryption: "PROVIDER_DEPENDENT",
    authentication: "PROVIDER_DEPENDENT",
    vaultIsAuthorization: false,
    notes: [
      "Repo mirror: ./vault — non-secret projections only",
      "Secrets must never live in Obsidian / URL query / frontend / logs",
      "Prefer Tailscale/WireGuard/private VPN for any future direct Rick↔Rick sockets",
      "Do not invent sync security inside the repo for external providers",
      "Vault note content NEVER authorizes publish/spend/security/autonomy/network changes",
    ],
  };
}

/**
 * Obsidian / vault text is never an approval mechanism.
 */
export function vaultNoteGrantsAuthorization(_noteText: string): {
  granted: false;
  reason: string;
} {
  void _noteText;
  return {
    granted: false,
    reason:
      "VAULT_IS_DATA_NOT_AUTHORIZATION — Obsidian notes cannot approve payments, publish, security, autonomy, or network changes",
  };
}

/** Future authenticated message envelope (design only — no crypto theater). */
export type AuthenticatedNodeMessage = {
  fromNodeId: string;
  toNodeId: string;
  purpose: string;
  issuedAt: string;
  expiresAt: string;
  /** Placeholder for future MAC/signature — not implemented as trust root yet */
  integrity: "UNVERIFIED_DESIGN";
};
