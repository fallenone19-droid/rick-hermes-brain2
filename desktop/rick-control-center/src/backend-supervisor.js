/**
 * Backend startup state machine (pure transitions + ownership tracking).
 */
"use strict";

const walls = require("./walls");
const { classifyPortState } = require("./port");
const { classifySqliteError } = require("./sqlite-errors");

const STATES = [
  "IDLE",
  "SINGLE_INSTANCE",
  "CHECKING_PORT",
  "ATTACHING",
  "CHECKING_WSL",
  "CHECKING_RUNTIME",
  "ENSURING_NODE",
  "DEPLOYING_PAYLOAD",
  "STARTING_BACKEND",
  "WAITING_HEALTH",
  "READY",
  "ERROR",
];

function initialSupervisorState() {
  return {
    state: "IDLE",
    launchedByApp: false,
    childPid: null,
    errorCode: null,
    userMessage: null,
    technicalDetails: null,
    runtimeUpdateAction: null,
    packagedCommit: null,
    deployedCommit: null,
    payloadHash: null,
  };
}

/** Details are shown to a person: always text, never "[object Object]". */
function detailsText(d) {
  if (d == null || d === "") return null;
  if (typeof d === "string") return d;
  try {
    return JSON.stringify(d).slice(0, 1200);
  } catch {
    return String(d);
  }
}

function transition(state, event) {
  const next = { ...state };
  switch (event.type) {
    case "ACQUIRE_SINGLE_INSTANCE":
      next.state = "SINGLE_INSTANCE";
      break;
    case "CHECK_PORT": {
      next.state = "CHECKING_PORT";
      const cls = classifyPortState(event.portInfo || {});
      if (cls.action === "ATTACH") {
        next.state = "ATTACHING";
        next.launchedByApp = false;
      } else if (cls.action === "START_BACKEND") {
        next.state = "CHECKING_WSL";
      } else {
        next.state = "ERROR";
        next.errorCode = cls.state;
        next.userMessage = cls.message || "Port conflict";
      }
      break;
    }
    case "WSL_OK":
      next.state = "CHECKING_RUNTIME";
      break;
    case "WSL_FAIL":
      next.state = "ERROR";
      next.errorCode = event.code || "WSL_UNAVAILABLE";
      next.userMessage = event.userMessage || "WSL is unavailable.";
      next.technicalDetails = detailsText(event.details);
      break;
    case "RUNTIME_OK":
      next.state = "ENSURING_NODE";
      break;
    case "RUNTIME_MISSING":
      // Canonical root may be created for approved path; missing server.js is OK
      // until payload deploy. Keep ERROR only when path invalid / policy reject.
      next.state = "ERROR";
      next.errorCode = "RICK_RUNTIME_NOT_FOUND";
      next.userMessage =
        event.userMessage ||
        "Rick runtime path is invalid. Rick will not create a second installation outside /home/omni/rick-canonical-runtime.";
      break;
    case "NODE_READY":
      next.state = "DEPLOYING_PAYLOAD";
      break;
    case "PAYLOAD_CURRENT":
    case "PAYLOAD_UPDATED":
      next.state = "STARTING_BACKEND";
      next.runtimeUpdateAction = event.action || null;
      next.packagedCommit = event.packagedCommit || null;
      next.deployedCommit = event.deployedCommit || null;
      next.payloadHash = event.payloadHash || null;
      break;
    case "PAYLOAD_FAIL":
      next.state = "ERROR";
      next.errorCode = event.code || "RUNTIME_DEPLOY_FAILED";
      next.userMessage =
        event.userMessage ||
        "Control Center runtime update failed. Rick will not launch a partially updated backend.";
      next.technicalDetails = detailsText(event.details);
      break;
    case "BACKEND_SPAWNED":
      next.state = "WAITING_HEALTH";
      next.launchedByApp = true;
      next.childPid = event.pid || null;
      break;
    case "HEALTH_OK":
      next.state = "READY";
      break;
    case "HEALTH_TIMEOUT":
      next.state = "ERROR";
      next.errorCode = "HEALTH_TIMEOUT";
      next.userMessage = "Control Center did not become healthy in time.";
      next.technicalDetails = detailsText(event.details);
      break;
    case "SQLITE_LOCK": {
      const cls = classifySqliteError(event.message);
      next.state = "ERROR";
      next.errorCode = cls.kind;
      next.userMessage = cls.userMessage;
      next.technicalDetails = event.message || null;
      break;
    }
    case "RESET":
      return initialSupervisorState();
    default:
      break;
  }
  return next;
}

function shouldTerminateBackendOnQuit(state) {
  // Only terminate backends this app launched.
  return Boolean(state && state.launchedByApp && state.childPid);
}

function shutdownPlan(state) {
  if (shouldTerminateBackendOnQuit(state)) {
    return {
      CLEAN_BACKEND_SHUTDOWN: "ATTEMPT",
      UNRELATED_BACKEND_TERMINATED: false,
      action: "SIGNAL_OWNED_CHILD",
      pid: state.childPid,
    };
  }
  return {
    CLEAN_BACKEND_SHUTDOWN: "PASS",
    UNRELATED_BACKEND_TERMINATED: false,
    action: "LEAVE_ATTACHED_BACKEND",
    pid: null,
  };
}

module.exports = {
  STATES,
  walls,
  initialSupervisorState,
  transition,
  shouldTerminateBackendOnQuit,
  shutdownPlan,
};
