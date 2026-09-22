/**
 * Control Center UI — futuristic mission-control IA (PR #333 visual rework).
 * Routes preserved; presentation-only.
 */

/** @typedef {{ href: string, label: string, locked?: boolean, note?: string, icon?: string }} NavItem */
/** @typedef {{ id: string, label: string, items: NavItem[] }} NavGroup */

export const NAV_GROUPS = /** @type {NavGroup[]} */ ([
  {
    id: "command",
    label: "Command",
    items: [
      { href: "/", label: "Command Center", icon: "home" },
      { href: "/chat", label: "Rick", icon: "rick" },
      { href: "/tasks", label: "Tasks", icon: "tasks" },
      { href: "/projects", label: "Projects", icon: "projects" },
      {
        href: "/multi-ai",
        label: "Agents",
        icon: "agents",
        locked: false,
        note: "COMPLETE — Finalization postmerge PASS",
      },
      { href: "/approvals", label: "Approvals", icon: "approvals" },
    ],
  },
  {
    id: "business",
    label: "Business",
    items: [
      { href: "/income", label: "Income", icon: "income" },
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
      { href: "/system", label: "Overview", icon: "system" },
      { href: "/night-shift", label: "Night Shift", icon: "night" },
      { href: "/system/sync", label: "Sync & Repair", icon: "sync" },
      { href: "/logs", label: "Logs", icon: "logs" },
      { href: "/runtime-sync", label: "Runtime / Health", icon: "health" },
      { href: "/settings", label: "Settings", icon: "settings" },
      { href: "/activity", label: "Rick Activity", icon: "activity" },
      { href: "/tasks/command", label: "Task Command", icon: "command" },
    ],
  },
]);

export const SYSTEM_ADVANCED_LINKS = [
  ["/ops", "Live Ops"],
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

export const EXTERNAL_RECOVERY_BOOTSTRAPPER =
  "C:\\Users\\falle\\AppData\\Local\\Rick\\rick-canonical-sync.ps1";

export const SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES = "NO";

/** Brand mark — original portal / neural AI insignia (not copyrighted characters). */
export function brandMarkSvg() {
  return `<svg class="brand-logo" width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
    <defs>
      <radialGradient id="portalCore" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#39FF88"/>
        <stop offset="55%" stop-color="#20E8F2"/>
        <stop offset="100%" stop-color="#0B1722"/>
      </radialGradient>
    </defs>
    <circle cx="18" cy="18" r="16" fill="#061018" stroke="rgba(32,232,242,0.45)" stroke-width="1.5"/>
    <circle cx="18" cy="18" r="10" fill="none" stroke="#39FF88" stroke-width="1.2" opacity="0.85" class="portal-ring"/>
    <circle cx="18" cy="18" r="5.5" fill="url(#portalCore)"/>
    <path d="M18 4v3.5M18 28.5V32M4 18h3.5M28.5 18H32" stroke="#20E8F2" stroke-width="1.2" opacity="0.7"/>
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

/** Original agent avatar families — not copyrighted character art. */
export function agentAvatarSvg(specialistId, role = "") {
  const id = String(specialistId || "").toLowerCase();
  const r = String(role || "").toLowerCase();
  let family = "ops";
  if (/scout|analyst|prospector|performance|navigator/.test(id) || /research|analysis|planning/.test(r))
    family = "research";
  else if (/forge|inspector|diagnostician|finisher|operations/.test(id) || /software|qa|build|delivery|internal/.test(r))
    family = "software";
  else if (/author|scriptwriter|publisher|artist|director|editor|producer/.test(id) || /writ|media|creat|art/.test(r))
    family = "creative";
  else if (/strategist|marketer|automation|dispatcher/.test(id) || /business|market|strateg/.test(r))
    family = "business";
  else if (/sentry|sentinel|guardian|auditor/.test(id) || /secur|guard|audit/.test(r))
    family = "security";
  else if (/archivist|librarian|contextor|toolmaster|toolsmith|modelsmith|quartermaster/.test(id) || /memory|context|tool|model|archiv/.test(r))
    family = "memory";

  const hues = {
    research: { a: "#39AFFF", b: "#20E8F2" },
    software: { a: "#20E8F2", b: "#39FF88" },
    creative: { a: "#A78BFA", b: "#20E8F2" },
    business: { a: "#FFB84A", b: "#20E8F2" },
    security: { a: "#39FF88", b: "#39AFFF" },
    memory: { a: "#39AFFF", b: "#A78BFA" },
    ops: { a: "#20E8F2", b: "#8FA8B9" },
  };
  const c = hues[family] || hues.ops;
  const shapes = {
    research: `<circle cx="16" cy="12" r="5" fill="none" stroke="${c.a}" stroke-width="1.5"/><path d="M16 17v4M13 21h6" stroke="${c.b}"/><circle cx="16" cy="12" r="2" fill="${c.b}"/>`,
    software: `<rect x="9" y="8" width="14" height="12" rx="2" fill="none" stroke="${c.a}"/><path d="M12 12h8M12 16h5" stroke="${c.b}"/><circle cx="22" cy="10" r="1.5" fill="${c.b}"/>`,
    creative: `<path d="M16 7l3 6h-6l3-6z" fill="${c.a}" opacity="0.85"/><rect x="10" y="15" width="12" height="7" rx="1" fill="none" stroke="${c.b}"/>`,
    business: `<path d="M8 22V12l8-5 8 5v10" fill="none" stroke="${c.a}"/><path d="M14 22v-6h4v6" stroke="${c.b}"/>`,
    security: `<path d="M16 6l8 3v6c0 5-3.5 8-8 10-4.5-2-8-5-8-10V9l8-3z" fill="none" stroke="${c.a}"/><path d="M13 15l2 2 4-4" stroke="${c.b}"/>`,
    memory: `<ellipse cx="16" cy="16" rx="8" ry="5" fill="none" stroke="${c.a}"/><ellipse cx="16" cy="13" rx="8" ry="5" fill="none" stroke="${c.b}"/><path d="M8 13v3M24 13v3" stroke="${c.a}"/>`,
    ops: `<circle cx="16" cy="14" r="7" fill="none" stroke="${c.a}"/><circle cx="16" cy="14" r="3" fill="${c.b}" opacity="0.7"/>`,
  };
  return `<svg class="agent-avatar" width="40" height="40" viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="10" fill="#061018" stroke="rgba(32,232,242,0.25)"/>
    ${shapes[family] || shapes.ops}
  </svg>`;
}

/** Original Rick AI orchestrator mark — eccentric scientist silhouette, not TV likeness. */
export function rickOrchestratorSvg() {
  return `<svg class="rick-avatar" width="72" height="72" viewBox="0 0 72 72" aria-hidden="true">
    <defs>
      <radialGradient id="rickGlow" cx="50%" cy="40%" r="55%">
        <stop offset="0%" stop-color="#39FF88" stop-opacity="0.55"/>
        <stop offset="100%" stop-color="#061018" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <circle cx="36" cy="36" r="34" fill="url(#rickGlow)" stroke="rgba(32,232,242,0.35)"/>
    <path d="M22 28c2-10 10-14 14-14s12 4 14 14c1 4-1 8-4 10l2 8c-4 2-8 3-12 3s-8-1-12-3l2-8c-3-2-5-6-4-10z" fill="#0D1B27" stroke="#20E8F2" stroke-width="1.4"/>
    <path d="M26 18c2-6 6-9 10-9s8 3 10 9" fill="none" stroke="#39FF88" stroke-width="1.5"/>
    <circle cx="30" cy="30" r="3" fill="#20E8F2"/><circle cx="42" cy="30" r="3" fill="#20E8F2"/>
    <path d="M30 40c2 3 10 3 12 0" stroke="#39FF88" fill="none"/>
    <path d="M18 34h6M48 34h6" stroke="#39AFFF" opacity="0.7"/>
  </svg>`;
}
