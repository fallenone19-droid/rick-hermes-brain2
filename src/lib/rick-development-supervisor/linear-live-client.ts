/**
 * Live Linear GraphQL client for Development Supervisor production path.
 * Fail closed when LINEAR_API_KEY absent or api.linear.app unreachable.
 * Never logs API keys.
 */
import { fetchWithTimeout } from "../external-call";
import type { LinearIssueStatus } from "./types";

export const LINEAR_API_HOST = "api.linear.app";
export const LINEAR_GRAPHQL_URL = `https://${LINEAR_API_HOST}/graphql`;

export type LinearLiveConfig = {
  apiKeyPresent: boolean;
  teamId: string | null;
  teamKey: string | null;
  readyStateName: string;
  doneStateName: string;
};

export type LinearLiveIssue = {
  id: string;
  identifier: string;
  title: string;
  description: string | null;
  url: string;
  stateName: string;
  stateType: string;
};

export type LinearLiveResult<T> =
  | { ok: true; value: T; detail: string }
  | {
      ok: false;
      status: "NOT_CONFIGURED" | "BLOCKED_EXTERNAL_INTEGRATION" | "HTTP_ERROR" | "NOT_FOUND";
      detail: string;
    };

function envTrim(name: string): string | null {
  const v = process.env[name]?.trim();
  return v && v.length > 0 ? v : null;
}

export function linearApiKeyPresent(): boolean {
  return Boolean(envTrim("LINEAR_API_KEY") || envTrim("LINEAR_API_TOKEN"));
}

export function readLinearLiveConfig(): LinearLiveConfig {
  return {
    apiKeyPresent: linearApiKeyPresent(),
    teamId: envTrim("LINEAR_TEAM_ID"),
    teamKey: envTrim("LINEAR_TEAM_KEY"),
    readyStateName:
      envTrim("LINEAR_READY_STATE_NAME") || "READY FOR APPROVAL",
    doneStateName: envTrim("LINEAR_DONE_STATE_NAME") || "Done",
  };
}

/** @deprecated alias — keep call sites stable */
export const getLinearLiveConfig = readLinearLiveConfig;

function apiKey(): string | null {
  return envTrim("LINEAR_API_KEY") || envTrim("LINEAR_API_TOKEN");
}

/** Map Linear workflow state name → supervisor LinearIssueStatus. */
export function mapLinearStateToStatus(
  stateName: string,
  stateType?: string,
): LinearIssueStatus {
  const n = stateName.trim().toUpperCase();
  if (n === "READY FOR APPROVAL" || n === "READY_FOR_APPROVAL") {
    return "READY FOR APPROVAL";
  }
  if (n === "APPROVED") return "APPROVED";
  if (n === "DONE" || stateType === "completed") return "Done";
  if (n === "CANCELED" || n === "CANCELLED" || stateType === "canceled") {
    return "Canceled";
  }
  if (n === "IN PROGRESS" || n === "STARTED" || stateType === "started") {
    return "In Progress";
  }
  if (n === "BACKLOG" || stateType === "backlog") return "Backlog";
  return "Todo";
}

async function linearGraphql<T>(
  query: string,
  variables?: Record<string, unknown>,
): Promise<LinearLiveResult<T>> {
  const key = apiKey();
  if (!key) {
    return {
      ok: false,
      status: "NOT_CONFIGURED",
      detail: "LINEAR_API_KEY absent",
    };
  }

  try {
    const res = await fetchWithTimeout(
      LINEAR_GRAPHQL_URL,
      {
        method: "POST",
        headers: {
          Authorization: key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query, variables }),
      },
      20_000,
      "Linear",
    );
    if (!res.ok) {
      return {
        ok: false,
        status: "HTTP_ERROR",
        detail: `Linear HTTP ${res.status}`,
      };
    }
    const body = (await res.json()) as {
      data?: T;
      errors?: Array<{ message?: string }>;
    };
    if (body.errors?.length) {
      return {
        ok: false,
        status: "HTTP_ERROR",
        detail: `Linear GraphQL: ${body.errors[0]?.message || "error"}`,
      };
    }
    if (!body.data) {
      return {
        ok: false,
        status: "HTTP_ERROR",
        detail: "Linear GraphQL empty data",
      };
    }
    return { ok: true, value: body.data, detail: "OK" };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const blocked =
      /ssl|syscall|econn|enotfound|fetch failed|network|blocked|egress|certificate/i.test(
        msg,
      );
    return {
      ok: false,
      status: blocked ? "BLOCKED_EXTERNAL_INTEGRATION" : "HTTP_ERROR",
      detail: blocked
        ? `Linear API unreachable (${LINEAR_API_HOST}) — egress/network blocked`
        : `Linear request failed: ${msg}`,
    };
  }
}

function stageMarker(stageId: string): string {
  return `rickStageId:${stageId}`;
}

/** Embed stable stage marker so later upserts can reuse the same issue. */
export function withStageMarker(description: string, stageId: string): string {
  const marker = stageMarker(stageId);
  if (description.includes(marker)) return description;
  return `${description.trimEnd()}\n\n---\n${marker}\n`;
}

function descriptionMentionsStageId(
  description: string | null | undefined,
  stageId: string,
): boolean {
  const d = description || "";
  if (!d) return false;
  if (d.includes(stageMarker(stageId))) return true;
  // Existing hand-authored issues use "stageId: self-coding-stage2"
  if (new RegExp(`stageId\\s*:\\s*${escapeRegExp(stageId)}\\b`, "i").test(d)) {
    return true;
  }
  return d.toLowerCase().includes(stageId.toLowerCase());
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function titlesLikelySame(a: string, b: string): boolean {
  const na = a.trim().toLowerCase();
  const nb = b.trim().toLowerCase();
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.includes(nb) || nb.includes(na)) return true;
  // Prefix overlap: "Rick Self-Coding Engine — Stage 2" vs long roadmap name
  const short = na.length <= nb.length ? na : nb;
  const long = na.length <= nb.length ? nb : na;
  if (short.length >= 24 && long.startsWith(short)) return true;
  return false;
}

function fuzzyStageTitleMatch(title: string, stageId: string): boolean {
  const t = title.toLowerCase();
  const id = stageId.toLowerCase();
  if (t.includes(id)) return true;
  // self-coding-stage2 ↔ "Self-Coding Engine — Stage 2"
  if (id.includes("self-coding") && /self[-\s]?coding/.test(t)) {
    const m = id.match(/stage(\d+)/);
    if (m) {
      return new RegExp(`stage\\s*${m[1]}\\b`).test(t);
    }
    return true;
  }
  return false;
}

function parseIssueNode(node: {
  id: string;
  identifier: string;
  title: string;
  description?: string | null;
  url: string;
  state: { name: string; type: string };
}): LinearLiveIssue {
  return {
    id: node.id,
    identifier: node.identifier,
    title: node.title,
    description: node.description ?? null,
    url: node.url,
    stateName: node.state.name,
    stateType: node.state.type,
  };
}

/**
 * Find an existing Linear issue for a canonical stageId.
 * Search order: description marker → stageId in description → title contains
 * stageId → bidirectional title hint → fuzzy self-coding title match.
 * Never create a duplicate when a real issue already exists.
 */
export async function findLiveLinearIssueByStageId(
  stageId: string,
  titleHint?: string | null,
): Promise<LinearLiveResult<LinearLiveIssue | null>> {
  const marker = stageMarker(stageId);
  const search = await linearGraphql<{
    searchIssues: {
      nodes: Array<{
        id: string;
        identifier: string;
        title: string;
        description?: string | null;
        url: string;
        state: { name: string; type: string };
      }>;
    };
  }>(
    `query($term: String!) {
      searchIssues(term: $term, first: 25, includeComments: false) {
        nodes {
          id identifier title description url
          state { name type }
        }
      }
    }`,
    { term: stageId },
  );
  if (!search.ok) return search;

  const nodes = search.value.searchIssues.nodes || [];
  const byMarker = nodes.find((n) =>
    (n.description || "").includes(marker),
  );
  if (byMarker) {
    return {
      ok: true,
      value: parseIssueNode(byMarker),
      detail: `Found by stage marker ${marker}`,
    };
  }
  const byDescStageId = nodes.find((n) =>
    descriptionMentionsStageId(n.description, stageId),
  );
  if (byDescStageId) {
    return {
      ok: true,
      value: parseIssueNode(byDescStageId),
      detail: "Found by stageId in description",
    };
  }
  const byIdInTitle = nodes.find((n) =>
    n.title.toLowerCase().includes(stageId.toLowerCase()),
  );
  if (byIdInTitle) {
    return {
      ok: true,
      value: parseIssueNode(byIdInTitle),
      detail: "Found by stageId in title",
    };
  }
  if (titleHint) {
    const byTitle = nodes.find((n) => titlesLikelySame(n.title, titleHint));
    if (byTitle) {
      return {
        ok: true,
        value: parseIssueNode(byTitle),
        detail: "Found by title hint",
      };
    }
  }
  const byFuzzy = nodes.find((n) => fuzzyStageTitleMatch(n.title, stageId));
  if (byFuzzy) {
    return {
      ok: true,
      value: parseIssueNode(byFuzzy),
      detail: "Found by fuzzy stage title match",
    };
  }
  return { ok: true, value: null, detail: "No matching Linear issue" };
}

async function resolveTeamId(): Promise<LinearLiveResult<string>> {
  const cfg = readLinearLiveConfig();
  if (cfg.teamId) {
    return { ok: true, value: cfg.teamId, detail: "LINEAR_TEAM_ID" };
  }
  const teams = await linearGraphql<{
    teams: { nodes: Array<{ id: string; key: string; name: string }> };
  }>(`query { teams { nodes { id key name } } }`);
  if (!teams.ok) return teams;
  const nodes = teams.value.teams.nodes || [];
  if (cfg.teamKey) {
    const match = nodes.find(
      (t) => t.key.toLowerCase() === cfg.teamKey!.toLowerCase(),
    );
    if (match) {
      return { ok: true, value: match.id, detail: `team key ${match.key}` };
    }
  }
  if (nodes.length === 1) {
    return { ok: true, value: nodes[0].id, detail: `sole team ${nodes[0].key}` };
  }
  const rick = nodes.find((t) => /rick|dev/i.test(t.name) || /rick|dev/i.test(t.key));
  if (rick) {
    return { ok: true, value: rick.id, detail: `matched team ${rick.key}` };
  }
  return {
    ok: false,
    status: "NOT_CONFIGURED",
    detail: "LINEAR_TEAM_ID / LINEAR_TEAM_KEY required (multiple teams)",
  };
}

async function resolveStateId(
  teamId: string,
  stateName: string,
): Promise<LinearLiveResult<string>> {
  const q = await linearGraphql<{
    team: {
      states: { nodes: Array<{ id: string; name: string; type: string }> };
    };
  }>(
    `query($id: String!) {
      team(id: $id) {
        states { nodes { id name type } }
      }
    }`,
    { id: teamId },
  );
  if (!q.ok) return q;
  const nodes = q.value.team?.states?.nodes || [];
  const exact = nodes.find(
    (s) => s.name.trim().toLowerCase() === stateName.trim().toLowerCase(),
  );
  if (exact) return { ok: true, value: exact.id, detail: exact.name };
  // common aliases
  const aliases =
    stateName.toUpperCase() === "READY FOR APPROVAL"
      ? ["ready for approval", "ready for review", "in review", "review"]
      : [stateName.toLowerCase()];
  const fuzzy = nodes.find((s) =>
    aliases.some((a) => s.name.toLowerCase().includes(a)),
  );
  if (fuzzy) return { ok: true, value: fuzzy.id, detail: fuzzy.name };
  return {
    ok: false,
    status: "NOT_FOUND",
    detail: `Linear state "${stateName}" not found on team`,
  };
}

export async function createLiveLinearIssue(opts: {
  stageId: string;
  title: string;
  description: string;
  readyForApproval: boolean;
}): Promise<LinearLiveResult<LinearLiveIssue>> {
  const team = await resolveTeamId();
  if (!team.ok) return team;
  const cfg = readLinearLiveConfig();
  let stateId: string | undefined;
  if (opts.readyForApproval) {
    const st = await resolveStateId(team.value, cfg.readyStateName);
    if (!st.ok) return st;
    stateId = st.value;
  }
  const desc = withStageMarker(opts.description, opts.stageId);
  const created = await linearGraphql<{
    issueCreate: {
      success: boolean;
      issue: {
        id: string;
        identifier: string;
        title: string;
        description?: string | null;
        url: string;
        state: { name: string; type: string };
      } | null;
    };
  }>(
    `mutation($input: IssueCreateInput!) {
      issueCreate(input: $input) {
        success
        issue {
          id identifier title description url
          state { name type }
        }
      }
    }`,
    {
      input: {
        teamId: team.value,
        title: opts.title,
        description: desc,
        ...(stateId ? { stateId } : {}),
      },
    },
  );
  if (!created.ok) return created;
  if (!created.value.issueCreate.success || !created.value.issueCreate.issue) {
    return {
      ok: false,
      status: "HTTP_ERROR",
      detail: "issueCreate unsuccessful",
    };
  }
  return {
    ok: true,
    value: parseIssueNode(created.value.issueCreate.issue),
    detail: "Created Linear issue",
  };
}

export async function updateLiveLinearIssue(opts: {
  issueId: string;
  title?: string;
  description?: string;
  setReadyForApproval?: boolean;
  setDone?: boolean;
}): Promise<LinearLiveResult<LinearLiveIssue>> {
  const team = await resolveTeamId();
  if (!team.ok) return team;
  const cfg = readLinearLiveConfig();
  let stateId: string | undefined;
  if (opts.setReadyForApproval) {
    const st = await resolveStateId(team.value, cfg.readyStateName);
    if (!st.ok) return st;
    stateId = st.value;
  } else if (opts.setDone) {
    const st = await resolveStateId(team.value, cfg.doneStateName);
    if (!st.ok) return st;
    stateId = st.value;
  }
  const updated = await linearGraphql<{
    issueUpdate: {
      success: boolean;
      issue: {
        id: string;
        identifier: string;
        title: string;
        description?: string | null;
        url: string;
        state: { name: string; type: string };
      } | null;
    };
  }>(
    `mutation($id: String!, $input: IssueUpdateInput!) {
      issueUpdate(id: $id, input: $input) {
        success
        issue {
          id identifier title description url
          state { name type }
        }
      }
    }`,
    {
      id: opts.issueId,
      input: {
        ...(opts.title ? { title: opts.title } : {}),
        ...(opts.description ? { description: opts.description } : {}),
        ...(stateId ? { stateId } : {}),
      },
    },
  );
  if (!updated.ok) return updated;
  if (!updated.value.issueUpdate.success || !updated.value.issueUpdate.issue) {
    return {
      ok: false,
      status: "HTTP_ERROR",
      detail: "issueUpdate unsuccessful",
    };
  }
  return {
    ok: true,
    value: parseIssueNode(updated.value.issueUpdate.issue),
    detail: "Updated Linear issue",
  };
}

/** Probe live Linear without mutating. */
export async function probeLinearLive(): Promise<{
  configured: boolean;
  reachable: boolean;
  detail: string;
}> {
  if (!linearApiKeyPresent()) {
    return {
      configured: false,
      reachable: false,
      detail: "LINEAR_API_KEY absent",
    };
  }
  const viewer = await linearGraphql<{ viewer: { id: string } }>(
    `query { viewer { id } }`,
  );
  if (!viewer.ok) {
    return {
      configured: true,
      reachable: false,
      detail: viewer.detail,
    };
  }
  return { configured: true, reachable: true, detail: "Linear viewer OK" };
}
