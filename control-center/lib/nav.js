/**
 * Control Center UI — exact-reference visual IA (PR #333).
 * Routes preserved; presentation-only. Reference labels mapped to real hrefs.
 *
 * Coming soon: nav entries whose pages are NO DATA or NOT CONNECTED move into a
 * collapsible section at the bottom. Pages and routes stay; entries return to
 * the main nav automatically once the page has real data.
 */

import { agentArtFamily } from "./art.js";
import { listActivity } from "./activity.js";
import { aggregateIncome, listIncomeSources } from "./income-providers.js";
import { listMoneyGoals } from "./money-goals.js";
import { listOpportunities } from "./opportunity-engine.js";
import { loadMarketReport } from "./market-page.js";
import { buildMoneyLedger } from "./money-ledger.js";
import { listIncomeExperiments } from "./income-experiment-tracker.js";

/** @typedef {{ href: string, label: string, locked?: boolean, note?: string, icon?: string }} NavItem */
/** @typedef {{ id: string, label: string, items: NavItem[] }} NavGroup */
/** @typedef {'READY'|'NO_DATA'|'NOT_CONNECTED'} NavPageReadinessKind */
/** @typedef {{ kind: NavPageReadinessKind, reason?: string }} NavPageReadiness */

/** Prefer Business labels when the same href appears in multiple groups. */
const COMING_SOON_LABEL_GROUP_PRIORITY = ["business", "mission", "system"];

/**
 * Primary nav mirrors the exact-reference silhouette.
 * Labels like Dashboard / Workflows / Memory map onto existing routes.
 * Canonical pages (Rick, Projects, Approvals, Business, System) remain reachable.
 */
export const NAV_GROUPS = /** @type {NavGroup[]} */ ([
  {
    id: "mission",
    label: "Mission",
    items: [
      { href: "/", label: "Command Center", icon: "home" },
      { href: "/system", label: "Dashboard", icon: "system" },
      { href: "/multi-ai", label: "Agents", icon: "agents" },
      { href: "/controller", label: "Controller", icon: "system" },
      { href: "/roadmap", label: "Roadmap", icon: "command" },
      { href: "/workers", label: "Workers", icon: "agents" },
      { href: "/permanent-ai-team", label: "Permanent AI Team", icon: "agents" },
      { href: "/tasks/command", label: "Workflows", icon: "command" },
      { href: "/tasks", label: "Tasks", icon: "tasks" },
      { href: "/projects", label: "Projects", icon: "projects" },
      { href: "/chat", label: "Rick", icon: "rick" },
      { href: "/jobs-board", label: "Jobs", icon: "tasks" },
      { href: "/morty-chat", label: "Morty", icon: "agents" },
      { href: "/studio", label: "Studio", icon: "projects" },
      { href: "/approvals", label: "Approvals", icon: "approvals" },
      { href: "/human-gate-policy", label: "Human-Gate Policy", icon: "approvals" },
      { href: "/event-stream", label: "Event Stream", icon: "activity" },
      { href: "/activity", label: "Memory", icon: "activity" },
      { href: "/reports", label: "Analytics", icon: "reports" },
      { href: "/income", label: "Integrations", icon: "income" },
      { href: "/health", label: "Health", icon: "health" },
      { href: "/runtime-sync", label: "Lab Equipment", icon: "health" },
      { href: "/settings", label: "Settings", icon: "settings" },
    ],
  },
  {
    id: "business",
    label: "Business",
    items: [
      { href: "/income", label: "Income", icon: "income" },
      { href: "/income-experiments", label: "Experiments", icon: "reports" },
      { href: "/market", label: "Market", icon: "reports" },
      { href: "/reports", label: "Reports", icon: "reports" },
      { href: "/money-goals", label: "Money Goals", icon: "goals" },
      { href: "/budget", label: "Budget / Spending", icon: "budget" },
      { href: "/ads", label: "Ads", icon: "ads" },
      { href: "/opportunities", label: "Opportunities", icon: "opp" },
    ],
  },
  {
    id: "system",
    label: "System",
    items: [
      // Phase 2: entries that pointed at a page already in Mission were removed (Overview = Dashboard,
      // Runtime / Health = Lab Equipment, Settings, Rick Activity = Memory, Task Command = Workflows).
      { href: "/night-shift", label: "Night Shift", icon: "night" },
      { href: "/system/sync", label: "Sync & Repair", icon: "sync" },
      { href: "/logs", label: "Logs", icon: "logs" },
      { href: "/evidence", label: "Evidence", icon: "logs" },
    ],
  },
]);

/** Business pages linked from each other. Order matches the Business nav group. */
export const BUSINESS_SUBNAV = [
  ["/income", "Income"],
  ["/income-experiments", "Experiments"],
  ["/market", "Market"],
  ["/reports", "Reports"],
  ["/money-goals", "Money Goals"],
  ["/budget", "Budget / Spending"],
  ["/ads", "Ads"],
  ["/opportunities", "Opportunities"],
];

export function businessSubnavHtml(activeHref, escapeHtmlFn = (s) => String(s ?? "")) {
  return `<nav class="biz-subnav" aria-label="Business">${BUSINESS_SUBNAV.map(
    ([href, label]) =>
      `<a href="${href}" class="${activeHref === href ? "active" : ""}">${escapeHtmlFn(label)}</a>`,
  ).join("")}</nav>`;
}

export const SYSTEM_ADVANCED_LINKS = [
  ["/controller", "Controller"],
  ["/roadmap", "Roadmap"],
  ["/workers", "Workers"],
  ["/permanent-ai-team", "Permanent AI Team"],
  ["/event-stream", "Event Stream"],
  ["/health", "Health"],
  ["/ops", "Live Ops"],
  ["/human-gate-policy", "Human-Gate Policy"],
  ["/runtime-sync", "Runtime Sync STATUS"],
  ["/perimeter", "Perimeter"],
  ["/worker-isolation", "Worker Isolation"],
  ["/cloud-local-transport", "Cloud↔Local Transport"],
  ["/monitoring", "Monitoring"],
  ["/recovery", "Recovery"],
  ["/tenant-isolation", "Tenant Isolation"],
  ["/status", "Dev Status"],
  ["/review", "OpenAI Review"],
  ["/audits", "Audits"],
  ["/logs", "Logs"],
  ["/evidence", "Evidence"],
  ["/receipts", "Receipts"],
  ["/settings", "Settings"],
  ["/tasks/command", "Task Command (Stage 3)"],
  ["/inbox", "Inbox (classic)"],
  ["/queue", "Queue (classic)"],
  ["/jobs", "Active Jobs (classic)"],
];

export function allNavHrefs() {
  const out = [];
  for (const g of NAV_GROUPS) {
    for (const i of g.items) out.push(i.href);
  }
  for (const [href] of SYSTEM_ADVANCED_LINKS) out.push(href);
  return out;
}

export function isNavActive(pathName, href) {
  if (href === "/") return pathName === "/";
  return pathName === href || pathName.startsWith(href + "/");
}

/**
 * Page-level readiness for nav placement. READY stays in the main groups;
 * NO_DATA / NOT_CONNECTED move into Coming soon until real data appears.
 * Fail-open to READY on probe errors so the shell never blanks.
 * @param {string} href
 * @returns {NavPageReadiness}
 */
const ARCHIVED_NAV = new Set([
  "/night-shift",
  "/permanent-ai-team",
  "/event-stream",
]);

export function navPageReadiness(href) {
  try {
    if (ARCHIVED_NAV.has(href)) {
      return { kind: "NOT_CONNECTED", reason: "Archived. Live Operations has the current loop." };
    }
    switch (href) {
      case "/income": {
        const ledger = buildMoneyLedger();
        if (ledger.hasRealData) return { kind: "READY" };
        const agg = aggregateIncome(listIncomeSources());
        if (!agg.anyConnected) {
          return { kind: "NOT_CONNECTED", reason: agg.label || "NOT CONNECTED · NO DATA" };
        }
        return { kind: "READY" };
      }
      case "/reports": {
        const agg = aggregateIncome(listIncomeSources());
        if (!agg.anyConnected) {
          return { kind: "NOT_CONNECTED", reason: "NOT CONNECTED · NO DATA" };
        }
        if (agg.actualSettled == null && agg.pending == null && agg.estimated == null) {
          return { kind: "NO_DATA", reason: "NO DATA" };
        }
        return { kind: "READY" };
      }
      case "/money-goals": {
        const goals = listMoneyGoals();
        if (!goals.length) return { kind: "NO_DATA", reason: "NO DATA" };
        return { kind: "READY" };
      }
      case "/income-experiments": {
        try {
          const exps = listIncomeExperiments();
          if (!exps.length) return { kind: "NO_DATA", reason: "NO DATA" };
          return { kind: "READY" };
        } catch {
          return { kind: "NO_DATA", reason: "NO DATA" };
        }
      }
      case "/budget": {
        const ledger = buildMoneyLedger();
        if (ledger.totals.spendKnown) return { kind: "READY" };
        return { kind: "NO_DATA", reason: "NO DATA" };
      }
      case "/ads":
        // Architecture-only page — no connected ads spend data yet.
        return { kind: "NO_DATA", reason: "NO DATA" };
      case "/market": {
        const loaded = loadMarketReport();
        if (loaded.status !== "LIVE") return { kind: "NO_DATA", reason: "NO DATA" };
        return { kind: "READY" };
      }
      case "/opportunities": {
        const rows = listOpportunities("ALL");
        if (!rows.length) return { kind: "NO_DATA", reason: "NO DATA" };
        return { kind: "READY" };
      }
      case "/activity": {
        const events = listActivity({ limit: 1 });
        if (!events.length) return { kind: "NO_DATA", reason: "NO DATA" };
        return { kind: "READY" };
      }
      default:
        return { kind: "READY" };
    }
  } catch {
    return { kind: "READY" };
  }
}

export function isComingSoonNavHref(href) {
  const r = navPageReadiness(href);
  return r.kind === "NO_DATA" || r.kind === "NOT_CONNECTED";
}

/**
 * Split NAV_GROUPS into primary groups (empty-state items removed) and a
 * deduped Coming soon list. Does not mutate NAV_GROUPS or delete any route.
 * @param {NavGroup[]} [groups]
 */
export function partitionNavForComingSoon(groups = NAV_GROUPS) {
  /** @type {Set<string>} */
  const comingSoonHrefs = new Set();
  for (const g of groups) {
    for (const item of g.items) {
      if (isComingSoonNavHref(item.href)) comingSoonHrefs.add(item.href);
    }
  }

  const primaryGroups = groups
    .map((g) => ({
      ...g,
      items: g.items.filter((item) => !comingSoonHrefs.has(item.href)),
    }))
    .filter((g) => g.items.length > 0);

  /** @type {Map<string, NavItem & { readiness: NavPageReadiness }>} */
  const comingSoonByHref = new Map();
  const rankedIds = [
    ...COMING_SOON_LABEL_GROUP_PRIORITY,
    ...groups.map((g) => g.id),
  ];
  const seenGroup = new Set();
  for (const id of rankedIds) {
    if (seenGroup.has(id)) continue;
    seenGroup.add(id);
    const g = groups.find((x) => x.id === id);
    if (!g) continue;
    for (const item of g.items) {
      if (!comingSoonHrefs.has(item.href) || comingSoonByHref.has(item.href)) {
        continue;
      }
      comingSoonByHref.set(item.href, {
        ...item,
        readiness: navPageReadiness(item.href),
      });
    }
  }

  return {
    primaryGroups,
    comingSoonItems: [...comingSoonByHref.values()],
  };
}

export const EXTERNAL_RECOVERY_BOOTSTRAPPER =
  "C:\\Users\\falle\\AppData\\Local\\Rick\\rick-canonical-sync.ps1";

export const SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES = "NO";

/** Brand mark — original portal / neural AI insignia. */
export function brandMarkSvg() {
  return `<svg class="brand-logo" width="40" height="40" viewBox="0 0 36 36" aria-hidden="true">
    <defs>
      <radialGradient id="portalCore" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#42ff86"/>
        <stop offset="55%" stop-color="#21ebff"/>
        <stop offset="100%" stop-color="#02080d"/>
      </radialGradient>
    </defs>
    <circle cx="18" cy="18" r="16" fill="#06121a" stroke="rgba(33,235,255,0.55)" stroke-width="1.5"/>
    <circle cx="18" cy="18" r="10" fill="none" stroke="#42ff86" stroke-width="1.4" opacity="0.9" class="portal-ring"/>
    <circle cx="18" cy="18" r="5.5" fill="url(#portalCore)"/>
    <path d="M18 4v3.5M18 28.5V32M4 18h3.5M28.5 18H32" stroke="#21ebff" stroke-width="1.3" opacity="0.85"/>
  </svg>`;
}

export function navIconSvg(name) {
  const common =
    'width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
  const paths = {
    home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10.5V20h14v-9.5"/>',
    rick: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c1.5-3.5 4-5 7-5s5.5 1.5 7 5"/><path d="M9 7.2 7.5 4.8M15 7.2l1.5-2.4"/>',
    tasks: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',
    projects: '<rect x="3" y="4" width="7" height="7" rx="1.5"/><rect x="14" y="4" width="7" height="7" rx="1.5"/><rect x="3" y="13" width="7" height="7" rx="1.5"/><rect x="14" y="13" width="7" height="7" rx="1.5"/>',
    agents: '<circle cx="8" cy="9" r="2.5"/><circle cx="16" cy="9" r="2.5"/><circle cx="12" cy="16" r="2.5"/><path d="M8 11.5c0 1.5 1.5 2.5 4 2.5s4-1 4-2.5"/>',
    approvals: '<path d="M9 12l2.2 2.2L16 9.5"/><rect x="3" y="4" width="18" height="16" rx="2"/>',
    income: '<path d="M12 3v18"/><path d="M7 8.5c0-2 2.2-3.5 5-3.5s5 1.4 5 3.5-2 3-5 3.5-5 1.5-5 3.5 2.2 3.5 5 3.5 5-1.4 5-3.5"/>',
    reports: '<path d="M4 19V5"/><path d="M4 19h16"/><path d="M8 15v-4M12 15V8M16 15v-6"/>',
    goals: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2"/>',
    budget: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18"/>',
    ads: '<path d="M4 12V8a2 2 0 0 1 2-2h7l5 4v4l-5 4H6a2 2 0 0 1-2-2v-4z"/><path d="M14 10v4"/>',
    opp: '<path d="M12 3l2.2 4.5L19 8.2l-3.5 3.4.8 4.9L12 14.8 7.7 16.5l.8-4.9L5 8.2l4.8-.7L12 3z"/>',
    system: '<circle cx="12" cy="12" r="3"/><path d="M12 2v2.5M12 19.5V22M4.2 4.2l1.8 1.8M18 18l1.8 1.8M2 12h2.5M19.5 12H22M4.2 19.8 6 18M18 6l1.8-1.8"/>',
    night: '<path d="M17 14.5A7.5 7.5 0 0 1 9.5 7 6 6 0 1 0 17 14.5z"/>',
    sync: '<path d="M4 12a8 8 0 0 1 13.5-5.8L20 4v6h-6"/><path d="M20 12a8 8 0 0 1-13.5 5.8L4 20v-6h6"/>',
    logs: '<path d="M7 4h10a2 2 0 0 1 2 2v14l-3-2-3 2-3-2-3 2V6a2 2 0 0 1 2-2z"/><path d="M9 9h6M9 13h6"/>',
    health: '<path d="M22 12h-4l-2 5-4-10-2 5H2"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9c.3.6.9 1 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    activity: '<path d="M4 12h4l2-6 4 12 2-6h4"/>',
    command: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 15l3-3-3-3M12 15h5"/>',
  };
  const inner = paths[name] || paths.system;
  return `<svg ${common}>${inner}</svg>`;
}

/** Fallback SVG avatar (when art image unavailable). Prefer agentArtImg in pages. */
export function agentAvatarSvg(specialistId, role = "") {
  const family = agentArtFamily(specialistId, role);
  const hues = {
    research: { a: "#38aefb", b: "#21ebff" },
    software: { a: "#21ebff", b: "#42ff86" },
    creative: { a: "#A78BFA", b: "#21ebff" },
    business: { a: "#ffc64a", b: "#21ebff" },
    security: { a: "#42ff86", b: "#38aefb" },
    memory: { a: "#38aefb", b: "#A78BFA" },
    ops: { a: "#21ebff", b: "#8FA8B9" },
  };
  const c = hues[family] || hues.ops;
  return `<svg class="agent-avatar" width="40" height="40" viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="10" fill="#06121a" stroke="rgba(33,235,255,0.35)"/>
    <circle cx="16" cy="14" r="7" fill="none" stroke="${c.a}" stroke-width="1.5"/>
    <circle cx="16" cy="14" r="3" fill="${c.b}" opacity="0.75"/>
  </svg>`;
}

export function rickOrchestratorSvg() {
  return `<img class="rick-avatar rick-art" src="/art/exact-reference/06-rick-orchestrator.png" alt="Rick AI Orchestrator" width="260" height="260" loading="lazy" decoding="async"/>`;
}
