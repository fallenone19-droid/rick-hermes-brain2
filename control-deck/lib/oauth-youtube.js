/**
 * YouTube OAuth (read-only scopes) — Stage 2.1.
 * Scopes: youtube.readonly only. No write scopes.
 */
import https from "node:https";
import {
  getSecret,
  getPublicConfig,
  setSecret,
  newOAuthState,
  consumeOAuthState,
  appBaseUrl,
} from "./oauth-store.js";
import { redactSecretsInText } from "./security.js";

const READ_SCOPES = [
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/yt-analytics.readonly",
].join(" ");

function clientId() {
  return getPublicConfig("GOOGLE_CLIENT_ID") || getPublicConfig("YOUTUBE_CLIENT_ID") || process.env.GOOGLE_CLIENT_ID || "";
}

function clientSecret() {
  return getSecret("GOOGLE_CLIENT_SECRET") || process.env.GOOGLE_CLIENT_SECRET || "";
}

export function youtubeOAuthReady() {
  return Boolean(clientId() && clientSecret());
}

export function youtubeAuthorizeUrl() {
  if (!youtubeOAuthReady()) {
    const err = new Error("MISSING_SECURE_CONFIGURATION");
    err.code = "MISSING_SECURE_CONFIGURATION";
    throw err;
  }
  const state = newOAuthState();
  const redirect = `${appBaseUrl().replace(/\/$/, "")}/oauth/youtube/callback`;
  const params = new URLSearchParams({
    client_id: clientId(),
    redirect_uri: redirect,
    response_type: "code",
    scope: READ_SCOPES,
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

function postForm(urlStr, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    if (u.hostname !== "oauth2.googleapis.com") {
      reject(Object.assign(new Error("UNSUPPORTED host"), { code: "UNSUPPORTED" }));
      return;
    }
    const data = new URLSearchParams(body).toString();
    const req = https.request(
      urlStr,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "Content-Length": Buffer.byteLength(data),
        },
        timeout: 15000,
      },
      (res) => {
        let raw = "";
        res.on("data", (c) => (raw += c));
        res.on("end", () => {
          try {
            const json = JSON.parse(raw);
            if (res.statusCode >= 400) {
              reject(
                Object.assign(
                  new Error(
                    redactSecretsInText(json.error_description || json.error || `HTTP ${res.statusCode}`),
                  ),
                  { code: json.error === "redirect_uri_mismatch" ? "OAUTH_REDIRECT_MISMATCH" : "PROVIDER_ERROR" },
                ),
              );
              return;
            }
            resolve(json);
          } catch {
            reject(Object.assign(new Error("INVALID_RESPONSE"), { code: "INVALID_RESPONSE" }));
          }
        });
      },
    );
    req.on("error", (e) =>
      reject(Object.assign(new Error(redactSecretsInText(e.message)), { code: "NETWORK_ERROR" })),
    );
    req.write(data);
    req.end();
  });
}

export async function youtubeHandleCallback(query) {
  if (query.error) {
    const code =
      query.error === "access_denied"
        ? "PERMISSION_DENIED"
        : String(query.error).toUpperCase();
    return { ok: false, code, message: String(query.error_description || query.error) };
  }
  if (!consumeOAuthState(query.state)) {
    return { ok: false, code: "OAUTH_STATE_REJECTED", message: "Invalid OAuth state" };
  }
  if (!query.code) {
    return { ok: false, code: "INVALID_RESPONSE", message: "Missing code" };
  }
  const redirect = `${appBaseUrl().replace(/\/$/, "")}/oauth/youtube/callback`;
  try {
    const token = await postForm("https://oauth2.googleapis.com/token", {
      code: query.code,
      client_id: clientId(),
      client_secret: clientSecret(),
      redirect_uri: redirect,
      grant_type: "authorization_code",
    });
    if (token.access_token) setSecret("YOUTUBE_ACCESS_TOKEN", token.access_token);
    if (token.refresh_token) setSecret("YOUTUBE_REFRESH_TOKEN", token.refresh_token);
    if (token.access_token) setSecret("GOOGLE_ACCESS_TOKEN", token.access_token);
    if (token.refresh_token) setSecret("GOOGLE_REFRESH_TOKEN", token.refresh_token);
    return { ok: true, code: "LIVE_CONNECTED", message: "YouTube read tokens stored server-side" };
  } catch (e) {
    return {
      ok: false,
      code: e.code || "PROVIDER_ERROR",
      message: redactSecretsInText(e.message || "token exchange failed"),
    };
  }
}

/** Refresh access token using refresh_token — server-side only */
export async function youtubeRefreshAccessToken() {
  const refresh = getSecret("YOUTUBE_REFRESH_TOKEN") || getSecret("GOOGLE_REFRESH_TOKEN");
  if (!refresh || !clientId() || !clientSecret()) {
    return { ok: false, code: "AUTH_REQUIRED" };
  }
  try {
    const token = await postForm("https://oauth2.googleapis.com/token", {
      client_id: clientId(),
      client_secret: clientSecret(),
      refresh_token: refresh,
      grant_type: "refresh_token",
    });
    if (token.access_token) {
      setSecret("YOUTUBE_ACCESS_TOKEN", token.access_token);
      setSecret("GOOGLE_ACCESS_TOKEN", token.access_token);
      return { ok: true };
    }
    return { ok: false, code: "PROVIDER_ERROR" };
  } catch (e) {
    return { ok: false, code: e.code || "TOKEN_EXPIRED", message: redactSecretsInText(e.message || "") };
  }
}
