/**
 * TikTok Desktop Login Kit OAuth — READ ONLY.
 * Local http://127.0.0.1 redirect + PKCE (S256 with HEX SHA256, TikTok Desktop rule).
 * Scopes: user.info.basic, user.info.stats only. No publish/upload/message/ads write.
 */
import https from "node:https";
import { createHash, randomBytes } from "node:crypto";
import {
  getSecret,
  getPublicConfig,
  setSecret,
  newOAuthState,
  consumeOAuthState,
  appBaseUrl,
} from "./oauth-store.js";
import { settingSet, settingGet } from "./db.js";
import { redactSecretsInText } from "./security.js";

export const TIKTOK_READ_SCOPES = ["user.info.basic", "user.info.stats"];
export const TIKTOK_WRITE_SCOPES_FORBIDDEN = [
  "video.publish",
  "video.upload",
  "video.list", // not requested; list can be read but we keep minimal
  "message.*",
];

const AUTHORIZE_URL = "https://www.tiktok.com/v2/auth/authorize/";
const TOKEN_URL = "https://open.tiktokapis.com/v2/oauth/token/";
const REDIRECT_PATH = "/oauth/tiktok/callback";

function clientKey() {
  return getPublicConfig("TIKTOK_CLIENT_KEY") || process.env.TIKTOK_CLIENT_KEY || "";
}

function clientSecret() {
  return getSecret("TIKTOK_CLIENT_SECRET") || process.env.TIKTOK_CLIENT_SECRET || "";
}

export function tiktokOAuthReady() {
  return Boolean(clientKey() && clientSecret());
}

export function tiktokRedirectUri() {
  return `${appBaseUrl().replace(/\/$/, "")}${REDIRECT_PATH}`;
}

/**
 * TikTok Desktop PKCE: code_challenge = HEX(SHA256(code_verifier)), NOT base64url.
 * Verifier: 43–128 chars from unreserved set.
 */
export function generatePkcePair() {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
  const len = 64;
  const bytes = randomBytes(len);
  let verifier = "";
  for (let i = 0; i < len; i++) verifier += chars[bytes[i] % chars.length];
  const challenge = createHash("sha256").update(verifier, "utf8").digest("hex");
  return { codeVerifier: verifier, codeChallenge: challenge, codeChallengeMethod: "S256" };
}

export function assertReadOnlyScopes(scopes = TIKTOK_READ_SCOPES) {
  const forbidden = ["video.publish", "video.upload"];
  const hit = scopes.filter((s) => forbidden.includes(s));
  if (hit.length) {
    const err = new Error(`WRITE_SCOPE_FORBIDDEN:${hit.join(",")}`);
    err.code = "WRITE_SCOPE_FORBIDDEN";
    throw err;
  }
  return { ok: true, scopes: [...scopes] };
}

export function tiktokAuthorizeUrl() {
  if (!tiktokOAuthReady()) {
    const err = new Error("MISSING_SECURE_CONFIGURATION");
    err.code = "MISSING_SECURE_CONFIGURATION";
    throw err;
  }
  assertReadOnlyScopes(TIKTOK_READ_SCOPES);
  const state = newOAuthState();
  const pkce = generatePkcePair();
  settingSet("oauth_tiktok_code_verifier", pkce.codeVerifier);
  settingSet("oauth_pending_platform", "tiktok");
  const params = new URLSearchParams({
    client_key: clientKey(),
    response_type: "code",
    scope: TIKTOK_READ_SCOPES.join(","),
    redirect_uri: tiktokRedirectUri(),
    state,
    code_challenge: pkce.codeChallenge,
    code_challenge_method: "S256",
  });
  return `${AUTHORIZE_URL}?${params}`;
}

function postForm(urlStr, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    if (u.hostname !== "open.tiktokapis.com") {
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
            // TikTok may return HTTP 200 with error object { code, message }
            const errObj = json.error && typeof json.error === "object" ? json.error : null;
            const errStr = typeof json.error === "string" ? json.error : null;
            const failed =
              res.statusCode >= 400 ||
              Boolean(json.error_description) ||
              Boolean(errStr) ||
              (errObj && errObj.code && errObj.code !== "ok");
            if (failed) {
              const errCode = errStr || errObj?.code || json.error_code || "PROVIDER_ERROR";
              reject(
                Object.assign(
                  new Error(
                    redactSecretsInText(
                      json.error_description || errObj?.message || String(errCode),
                    ),
                  ),
                  {
                    code:
                      String(errCode).includes("redirect")
                        ? "OAUTH_REDIRECT_MISMATCH"
                        : "PROVIDER_ERROR",
                  },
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

function storeTokens(token) {
  if (token.access_token) setSecret("TIKTOK_ACCESS_TOKEN", token.access_token);
  if (token.refresh_token) setSecret("TIKTOK_REFRESH_TOKEN", token.refresh_token);
  if (token.open_id) settingSet("tiktok_open_id", String(token.open_id));
  if (token.expires_in) {
    settingSet(
      "tiktok_access_expires_at",
      new Date(Date.now() + Number(token.expires_in) * 1000).toISOString(),
    );
  }
  // Clear PKCE verifier after use
  settingSet("oauth_tiktok_code_verifier", "");
}

export async function tiktokHandleCallback(query) {
  if (query.error) {
    const code =
      query.error === "access_denied"
        ? "PERMISSION_DENIED"
        : String(query.error).toUpperCase();
    settingSet("oauth_tiktok_code_verifier", "");
    return { ok: false, code, message: String(query.error_description || query.error) };
  }
  if (!consumeOAuthState(query.state)) {
    settingSet("oauth_tiktok_code_verifier", "");
    return { ok: false, code: "OAUTH_STATE_REJECTED", message: "Invalid OAuth state" };
  }
  if (!query.code) {
    return { ok: false, code: "INVALID_RESPONSE", message: "Missing code" };
  }
  const codeVerifier = settingGet("oauth_tiktok_code_verifier") || "";
  if (!codeVerifier) {
    return { ok: false, code: "PKCE_VERIFIER_MISSING", message: "PKCE code_verifier missing" };
  }
  try {
    const token = await postForm(TOKEN_URL, {
      client_key: clientKey(),
      client_secret: clientSecret(),
      code: query.code,
      grant_type: "authorization_code",
      redirect_uri: tiktokRedirectUri(),
      code_verifier: codeVerifier,
    });
    if (!token.access_token) {
      return { ok: false, code: "PROVIDER_ERROR", message: "No access_token in response" };
    }
    storeTokens(token);
    return { ok: true, code: "LIVE_CONNECTED", message: "TikTok read tokens stored server-side" };
  } catch (e) {
    settingSet("oauth_tiktok_code_verifier", "");
    return {
      ok: false,
      code: e.code || "PROVIDER_ERROR",
      message: redactSecretsInText(e.message || "token exchange failed"),
    };
  }
}

/** Refresh access token — server-side only. Stores rotated refresh_token when returned. */
export async function tiktokRefreshAccessToken() {
  const refresh = getSecret("TIKTOK_REFRESH_TOKEN");
  if (!refresh || !clientKey() || !clientSecret()) {
    return { ok: false, code: "AUTH_REQUIRED" };
  }
  try {
    const token = await postForm(TOKEN_URL, {
      client_key: clientKey(),
      client_secret: clientSecret(),
      grant_type: "refresh_token",
      refresh_token: refresh,
    });
    if (token.access_token) {
      storeTokens(token);
      return { ok: true };
    }
    return { ok: false, code: "PROVIDER_ERROR" };
  } catch (e) {
    return {
      ok: false,
      code: e.code || "TOKEN_EXPIRED",
      message: redactSecretsInText(e.message || ""),
    };
  }
}

export { AUTHORIZE_URL, TOKEN_URL, REDIRECT_PATH };
