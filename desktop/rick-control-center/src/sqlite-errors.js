/**
 * SQLite lock classification — never destructive recovery.
 */
"use strict";

const walls = require("./walls");

function classifySqliteError(message) {
  const msg = String(message || "");
  const locked =
    /database is locked/i.test(msg) ||
    /ERR_SQLITE_ERROR/i.test(msg) ||
    /errcode[:\s]*5\b/i.test(msg) ||
    /\bSQLITE_BUSY\b/i.test(msg);

  if (!locked) {
    return {
      kind: "OTHER",
      DATABASE_LOCK_DESTRUCTIVE_RECOVERY: walls.DATABASE_LOCK_DESTRUCTIVE_RECOVERY,
      userMessage: "Backend reported an unexpected database error.",
      allowedActions: ["SHOW_DIAGNOSTICS", "RETRY"],
    };
  }

  return {
    kind: "SQLITE_LOCKED",
    DATABASE_LOCK_DESTRUCTIVE_RECOVERY: false,
    userMessage:
      "Rick’s database is busy. Another Control Center may already be running. Rick will not delete or recreate the database.",
    allowedActions: [
      "CHECK_EXISTING_BACKEND",
      "ATTACH_IF_HEALTHY",
      "SHOW_DIAGNOSTICS",
      "RETRY_LATER",
    ],
    forbiddenActions: [
      "DELETE_DATABASE",
      "DELETE_WAL",
      "RECREATE_DB",
      "RESET_RICK",
    ],
  };
}

module.exports = { classifySqliteError };
