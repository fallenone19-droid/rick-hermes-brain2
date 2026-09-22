/**
 * Navigation allowlist + external link validation.
 */
"use strict";

const walls = require("./walls");

function isAllowedControlCenterUrl(url) {
  try {
    const u = new URL(String(url));
    if (u.protocol !== "http:") return false;
    if (u.hostname !== "127.0.0.1" && u.hostname !== "localhost") return false;
    if (String(u.port || "80") !== String(walls.CONTROL_CENTER_PORT)) return false;
    return true;
  } catch {
    return false;
  }
}

function isSafeExternalHttpUrl(url) {
  try {
    const u = new URL(String(url));
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    // Block localhost escape to file, custom schemes, etc.
    if (u.protocol === "file:") return false;
    return true;
  } catch {
    return false;
  }
}

function classifyNavigation(url) {
  const s = String(url || "");
  if (/^file:/i.test(s)) {
    return { allow: false, reason: "FILE_SCHEME_BLOCKED" };
  }
  if (isAllowedControlCenterUrl(s)) {
    return { allow: true, reason: "CONTROL_CENTER_ORIGIN" };
  }
  if (isSafeExternalHttpUrl(s)) {
    return { allow: false, openExternal: true, reason: "EXTERNAL_BROWSER" };
  }
  return { allow: false, reason: "NAVIGATION_BLOCKED" };
}

module.exports = {
  isAllowedControlCenterUrl,
  isSafeExternalHttpUrl,
  classifyNavigation,
};
