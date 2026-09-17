/**
 * Fixture session state machine only — no live session to Windows Local Rick.
 */
import type { SessionState } from "./types";

export type FixtureSession = {
  sessionId: string;
  state: SessionState;
  authenticatedAt?: string;
  label: "FIXTURE" | "FIXTURE_ONLY" | "NOT_LIVE";
  reauthRequiredForResume: boolean;
  actionAuthorityRetained: boolean;
};

export function createFixtureSession(
  sessionId = `sess_fixture_${Date.now()}`,
): FixtureSession {
  return {
    sessionId,
    state: "CONNECTING",
    label: "FIXTURE",
    reauthRequiredForResume: true,
    actionAuthorityRetained: false,
  };
}

export function advanceFixtureSession(
  session: FixtureSession,
  next: SessionState,
  opts?: { reauthenticated?: boolean },
): FixtureSession {
  if (session.state === "DISCONNECTED" && next === "AUTHENTICATED") {
    if (!opts?.reauthenticated) {
      return {
        ...session,
        state: "DISCONNECTED",
        reauthRequiredForResume: true,
        actionAuthorityRetained: false,
      };
    }
    return {
      ...session,
      state: "AUTHENTICATED",
      authenticatedAt: new Date().toISOString(),
      reauthRequiredForResume: false,
      actionAuthorityRetained: false, // transport auth ≠ action authority
      label: "FIXTURE",
    };
  }

  if (next === "AUTHENTICATED") {
    return {
      ...session,
      state: "AUTHENTICATED",
      authenticatedAt: new Date().toISOString(),
      actionAuthorityRetained: false,
      label: "FIXTURE",
    };
  }

  if (next === "DEGRADED") {
    return {
      ...session,
      state: "DEGRADED",
      actionAuthorityRetained: false,
      label: "FIXTURE",
    };
  }

  if (next === "DISCONNECTED") {
    return {
      ...session,
      state: "DISCONNECTED",
      reauthRequiredForResume: true,
      actionAuthorityRetained: false,
      label: "FIXTURE",
    };
  }

  return { ...session, state: next, label: "FIXTURE" };
}

/** Stale authenticated/disconnected session cannot retain action authority. */
export function staleSessionRetainsActionAuthority(
  session: FixtureSession,
): false {
  void session;
  return false;
}

export function resumeRequiresReauth(session: FixtureSession): boolean {
  return (
    session.state === "DISCONNECTED" || session.reauthRequiredForResume === true
  );
}
