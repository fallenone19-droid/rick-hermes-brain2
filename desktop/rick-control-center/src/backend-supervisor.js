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
  };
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
      next.technicalDetails = event.details || null;
      break;
    case "RUNTIME_OK":
      next.state = "ENSURING_NODE";
      break;
    case "RUNTIME_MISSING":
      next.state = "ERROR";
      next.errorCode = "RICK_RUNTIME_NOT_FOUND";
      next.userMessage =
        "Rick runtime not found at /home/omni/rick-canonical-runtime. Rick will not create a second installation.";
      break;
    case "NODE_READY":
      next.state = "STARTING_BACKEND";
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
      next.technicalDetails = event.details || null;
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
