/**
 * Control Center UI Modernization Stage 1 — command-center information architecture.
 * Top-level: Home · Rick · Tasks · Projects · Agents · Approvals · Business · System.
 * Old technical routes remain reachable under System / Advanced.
 */

/** @typedef {{ href: string, label: string, locked?: boolean, note?: string, icon?: string }} NavItem */
/** @typedef {{ id: string, label: string, items: NavItem[] }} NavGroup */

/** Primary grouped nav for modern shell */
export const NAV_GROUPS = /** @type {NavGroup[]} */ ([
  {
    id: "command",
    label: "Command",
    items: [
      { href: "/", label: "Home", icon: "home" },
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

/**
 * Legacy / advanced routes preserved under System (must not regress).
 * Still linked from System hub; not all appear in primary sidebar.
 */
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

/** Flat list for active-state matching (primary + advanced). */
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

/** External Windows recovery bootstrapper — never remove; UI documents only. */
export const EXTERNAL_RECOVERY_BOOTSTRAPPER =
  "C:\\Users\\falle\\AppData\\Local\\Rick\\rick-canonical-sync.ps1";

export const SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES = "NO";

/** Compact SVG icons for sidebar (inline, no external assets). */
export function navIconSvg(name) {
  const common =
    'width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
  const paths = {
    home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10.5V20h14v-9.5"/>',
    rick: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c1.5-3.5 4-5 7-5s5.5 1.5 7 5"/>',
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
