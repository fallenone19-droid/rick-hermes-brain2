/**
 * Control Center Stage A — grouped primary navigation.
 * Old technical routes remain reachable under System / Advanced.
 */

/** @typedef {{ href: string, label: string, locked?: boolean, note?: string }} NavItem */
/** @typedef {{ id: string, label: string, items: NavItem[] }} NavGroup */

/** Primary grouped nav for modern shell */
export const NAV_GROUPS = /** @type {NavGroup[]} */ ([
  {
    id: "overview",
    label: "Overview",
    items: [
      { href: "/", label: "Home" },
      { href: "/chat", label: "Chat with Rick" },
      { href: "/tasks", label: "Tasks" },
      { href: "/tasks/command", label: "Task Command" },
      { href: "/activity", label: "Rick Activity" },
    ],
  },
  {
    id: "business",
    label: "Business",
    items: [
      { href: "/income", label: "Income" },
      { href: "/reports", label: "Reports" },
      { href: "/money-goals", label: "Money Goals" },
      { href: "/budget", label: "Budget / Spending" },
      { href: "/ads", label: "Ads" },
      { href: "/opportunities", label: "Opportunities" },
      { href: "/projects", label: "Projects" },
    ],
  },
  {
    id: "operations",
    label: "Operations",
    items: [
      { href: "/night-shift", label: "Night Shift" },
      { href: "/approvals", label: "Approvals" },
    ],
  },
  {
    id: "system",
    label: "System",
    items: [
      { href: "/system", label: "System" },
      { href: "/system/sync", label: "Sync & Repair" },
    ],
  },
  {
    id: "future",
    label: "Future",
    items: [
      {
        href: "/multi-ai",
        label: "Multi-AI",
        locked: false,
        note: "COMPLETE — Finalization postmerge PASS",
      },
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
