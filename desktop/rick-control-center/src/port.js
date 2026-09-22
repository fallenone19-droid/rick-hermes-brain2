/**
 * Port conflict classification — never kill unrelated processes.
 */
"use strict";

const walls = require("./walls");

function classifyPortState(opts = {}) {
  const {
    port = walls.CONTROL_CENTER_PORT,
    listening = false,
    health = null,
  } = opts;

  if (!listening) {
    return { state: "FREE", action: "START_BACKEND", port };
  }
  if (health && health.healthy) {
    return { state: "CANONICAL_HEALTHY", action: "ATTACH", port };
  }
  if (health && health.code === "UNRELATED_OR_MALFORMED") {
    return {
      state: "PORT_8788_CONFLICT",
      action: "DIAGNOSTIC",
      port,
      message:
        "Port 8788 is in use by a process that is not the canonical Rick Control Center. Rick will not terminate it.",
    };
  }
  return {
    state: "PORT_BUSY_UNHEALTHY",
    action: "DIAGNOSTIC",
    port,
    message:
      "Port 8788 is occupied but Control Center health check failed. Rick will not kill the process blindly.",
  };
}

module.exports = { classifyPortState };
