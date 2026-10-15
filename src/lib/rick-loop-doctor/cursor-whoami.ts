/**
 * "Who owns Rick's Cursor API key, and can that account see these runs?" A read-only check for the doctor
 * (`rick-loop-doctor.mts --cursor-whoami <agent id>...`). The doctor loads the key the way it always does; this module
 * only gets a transport, calls Cursor's `me` endpoint and the agent endpoint, and prints a short whitelist of fields:
 * the key's NAME and the account EMAIL, and for each agent id whether it is visible and its name, status, and creation
 * time. It never prints the key, a header, or any other response field.
 */

export type WhoamiTransport = {
  request(opts: { method: string; path: string; body?: unknown }): Promise<{ status: number; json: unknown }>;
};

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const text = (v: unknown, max = 120): string => (typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Pure: the whitelisted summary of a `me` answer. */
export function summarizeMe(status: number, json: unknown): string {
  if (status === 401 || status === 403) return `me: HTTP ${status}, the key was refused (no account information).`;
  if (status !== 200) return `me: HTTP ${status}, no account information.`;
  const j = rec(json);
  const user = rec(j.user);
  const email = text(j.userEmail) || text(j.email) || text(user.email);
  const keyName = text(j.apiKeyName) || text(j.keyName) || text(j.name);
  const created = text(j.createdAt) || text(j.created_at);
  return `key name: ${keyName || "(not given)"}; account email: ${email || "(not given)"}${created ? `; key created: ${created}` : ""}`;
}

/** Pure: the whitelisted summary of one agent lookup. */
export function summarizeAgent(id: string, status: number, json: unknown): string {
  if (status === 200) {
    const j = rec(json);
    const agent = rec(j.agent && typeof j.agent === "object" ? j.agent : j);
    const name = text(agent.name);
    const state = text(agent.status) || text(agent.state);
    const created = text(agent.createdAt) || text(agent.created_at);
    return `${id}: VISIBLE under this account${name ? `; name: ${name}` : ""}${state ? `; status: ${state}` : ""}${created ? `; created: ${created}` : ""}`;
  }
  if (status === 404) return `${id}: NOT visible under this account (HTTP 404).`;
  if (status === 401 || status === 403) return `${id}: HTTP ${status}, access refused.`;
  return `${id}: HTTP ${status}.`;
}

export async function runCursorWhoami(transport: WhoamiTransport, agentIds: string[]): Promise<string[]> {
  const lines: string[] = [];
  let me = await transport.request({ method: "GET", path: "/me" });
  if (me.status === 404) {
    // Some Cursor API versions serve `me` under /v0; the transport adds /v1, so step back out.
    me = await transport.request({ method: "GET", path: "/../v0/me" });
  }
  lines.push(summarizeMe(me.status, me.json));
  for (const id of agentIds) {
    if (!/^bc-[A-Za-z0-9-]{8,60}$/.test(id)) {
      lines.push(`${id.slice(0, 40)}: not an agent id, skipped.`);
      continue;
    }
    const res = await transport.request({ method: "GET", path: `/agents/${encodeURIComponent(id)}` });
    lines.push(summarizeAgent(id, res.status, res.json));
  }
  return lines;
}
