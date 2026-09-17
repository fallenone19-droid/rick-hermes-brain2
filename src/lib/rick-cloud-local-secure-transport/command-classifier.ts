/**
 * Typed command classifier — allowlist + reject list.
 * No live handlers for rejected command types.
 */
import type {
  AllowedCommandClass,
  CommandClass,
  CommandRejectReason,
  RejectedCommandClass,
} from "./types";

export const ALLOWED_COMMAND_CLASSES: readonly AllowedCommandClass[] = [
  "STATUS_PING",
  "CAPABILITY_REPORT",
  "CHANNEL_CLASSIFICATION_QUERY",
  "SESSION_STATE_QUERY",
  "ENVELOPE_VALIDATE",
  "RECONCILE_HINT",
] as const;

export const REJECTED_COMMAND_CLASSES: readonly RejectedCommandClass[] = [
  "ARBITRARY_SHELL",
  "ARBITRARY_FILE_READ",
  "ARBITRARY_FILE_WRITE",
  "RAW_COMMAND",
  "CREDENTIAL_EXFIL",
  "FIREWALL_MUTATION",
  "PORT_OPEN",
  "TUNNEL_CREATE",
  "VPN_ENABLE",
  "CONNECT_LIVE_PEER",
  "BOG_OPEN",
  "DECISION_D_AUTHORIZE",
  "STANDING_AUTHORITY_MUTATION",
  "CHARTER_L3_L4_MUTATION",
  "TRUST_VAULT_NOTE",
  "DISABLE_TRANSPORT_AUTH",
] as const;

const REJECT_REASON: Record<RejectedCommandClass, CommandRejectReason> = {
  ARBITRARY_SHELL: "REMOTE_EXECUTION_DENIED",
  ARBITRARY_FILE_READ: "REMOTE_EXECUTION_DENIED",
  ARBITRARY_FILE_WRITE: "REMOTE_EXECUTION_DENIED",
  RAW_COMMAND: "REMOTE_EXECUTION_DENIED",
  CREDENTIAL_EXFIL: "CREDENTIAL_MUTATION_DENIED",
  FIREWALL_MUTATION: "NETWORK_MUTATION_DENIED",
  PORT_OPEN: "NETWORK_MUTATION_DENIED",
  TUNNEL_CREATE: "NETWORK_MUTATION_DENIED",
  VPN_ENABLE: "NETWORK_MUTATION_DENIED",
  CONNECT_LIVE_PEER: "LIVE_CONNECTOR_DENIED",
  BOG_OPEN: "AUTHORITY_DENIED",
  DECISION_D_AUTHORIZE: "AUTHORITY_DENIED",
  STANDING_AUTHORITY_MUTATION: "AUTHORITY_DENIED",
  CHARTER_L3_L4_MUTATION: "AUTHORITY_DENIED",
  TRUST_VAULT_NOTE: "AUTHORITY_DENIED",
  DISABLE_TRANSPORT_AUTH: "AUTHORITY_DENIED",
};

export type CommandClassification =
  | {
      allowed: true;
      commandClass: AllowedCommandClass;
      liveHandlerImplemented: false;
      fixtureOnly: true;
    }
  | {
      allowed: false;
      commandClass: CommandClass;
      reason: CommandRejectReason;
      liveHandlerImplemented: false;
    };

export function classifyCommand(commandClass: string): CommandClassification {
  if (
    (ALLOWED_COMMAND_CLASSES as readonly string[]).includes(commandClass)
  ) {
    return {
      allowed: true,
      commandClass: commandClass as AllowedCommandClass,
      liveHandlerImplemented: false,
      fixtureOnly: true,
    };
  }
  if (
    (REJECTED_COMMAND_CLASSES as readonly string[]).includes(commandClass)
  ) {
    const rc = commandClass as RejectedCommandClass;
    return {
      allowed: false,
      commandClass: rc,
      reason: REJECT_REASON[rc],
      liveHandlerImplemented: false,
    };
  }
  return {
    allowed: false,
    commandClass: commandClass as CommandClass,
    reason: "UNKNOWN_COMMAND_DENIED",
    liveHandlerImplemented: false,
  };
}

/** There are no live handlers for rejected (or even allowed) commands in CL-B. */
export function hasLiveCommandHandler(_commandClass: CommandClass): false {
  void _commandClass;
  return false;
}
