export function send(res, status, body, headers = {}) {
  let payload;
  let type;
  if (Buffer.isBuffer(body)) {
    payload = body;
    type = "application/octet-stream";
  } else if (typeof body === "string") {
    payload = body;
    type = body.trimStart().startsWith("<")
      ? "text/html; charset=utf-8"
      : "text/plain; charset=utf-8";
  } else {
    payload = JSON.stringify(body);
    type = "application/json; charset=utf-8";
  }
  res.writeHead(status, { "Content-Type": type, ...headers });
  res.end(payload);
}

export function redirect(res, location, status = 302) {
  res.writeHead(status, { Location: location });
  res.end();
}

export function parseCookies(req) {
  const raw = req.headers.cookie || "";
  const out = {};
  for (const part of raw.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (!k) continue;
    out[k] = decodeURIComponent(rest.join("=") || "");
  }
  return out;
}

export function setCookie(res, name, value, opts = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  if (opts.httpOnly !== false) parts.push("HttpOnly");
  if (opts.secure) parts.push("Secure");
  parts.push(`SameSite=${opts.sameSite || "Lax"}`);
  parts.push(`Path=${opts.path || "/"}`);
  if (opts.maxAge != null) parts.push(`Max-Age=${opts.maxAge}`);
  const prev = res.getHeader("Set-Cookie");
  const next = Array.isArray(prev)
    ? [...prev, parts.join("; ")]
    : prev
      ? [prev, parts.join("; ")]
      : parts.join("; ");
  res.setHeader("Set-Cookie", next);
}

export async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString("utf8");
  const ctype = req.headers["content-type"] || "";
  if (ctype.includes("application/json")) {
    try {
      return JSON.parse(raw || "{}");
    } catch {
      return {};
    }
  }
  const params = new URLSearchParams(raw);
  return Object.fromEntries(params.entries());
}

export function clientIp(req) {
  if (process.env.TRUST_PROXY === "true") {
    const xff = req.headers["x-forwarded-for"];
    if (typeof xff === "string" && xff.length) return xff.split(",")[0].trim();
  }
  return req.socket?.remoteAddress || "unknown";
}

export function wantsHttps(req) {
  return (
    req.headers["x-forwarded-proto"] === "https" ||
    process.env.FORCE_HTTPS === "1"
  );
}
