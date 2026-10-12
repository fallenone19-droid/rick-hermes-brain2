/**
 * Command Center theme: name, persona, art set, and colors.
 * One JSON file per theme under lib/themes/<id>/theme.json.
 * RICK_CC_THEME picks the theme (default "rick"). New art drops in by
 * changing the art paths in that file; no code change.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const THEMES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "themes");
const DEFAULT_THEME_ID = "rick";
const COLOR_KEYS = ["bg", "panel", "panel2", "line", "text", "muted", "accent", "accent2", "warn", "bad"];
const SAFE_COLOR = /^#[0-9a-fA-F]{3,8}$/;
const SAFE_ART = /^\/art\/[A-Za-z0-9_./-]+$/;

const FALLBACK = {
  id: DEFAULT_THEME_ID,
  name: "RICK",
  product: "AI Command Center",
  tagline: "",
  sign: "",
  quote: "",
  location: "",
  title: "",
  orchestratorLabel: "AI Orchestrator",
  teamLine: "",
  footer: "",
  footerSteps: [],
  featuredAgents: [],
  art: { avatar: "", avatarThumb: "", headerScene: "", deskScene: "", agents: {}, families: {} },
  colors: {
    bg: "#02080d",
    panel: "#06151d",
    panel2: "#0a1f2a",
    line: "#15485c",
    text: "#dff8ff",
    muted: "#86aab8",
    accent: "#43ff8f",
    accent2: "#25e3ff",
    warn: "#ffcb4d",
    bad: "#ff5a6e",
  },
};

function safeId(id) {
  const clean = String(id || "").toLowerCase().replace(/[^a-z0-9_-]/g, "");
  return clean || DEFAULT_THEME_ID;
}

function artPath(value) {
  const v = String(value || "");
  return SAFE_ART.test(v) && !v.includes("..") ? v : "";
}

function artMap(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    const p = artPath(v);
    if (p) out[String(k).toLowerCase()] = p;
  }
  return out;
}

/** Merge a raw theme over the fallback. Bad colors and art paths are dropped. */
export function normalizeTheme(raw) {
  const t = raw && typeof raw === "object" ? raw : {};
  const str = (k) => (typeof t[k] === "string" ? t[k] : FALLBACK[k]);
  const colors = { ...FALLBACK.colors };
  for (const k of COLOR_KEYS) {
    const v = t.colors?.[k];
    if (typeof v === "string" && SAFE_COLOR.test(v)) colors[k] = v;
  }
  const art = t.art || {};
  return {
    id: safeId(t.id),
    name: str("name"),
    product: str("product"),
    tagline: str("tagline"),
    sign: str("sign"),
    quote: str("quote"),
    location: str("location"),
    title: str("title"),
    orchestratorLabel: str("orchestratorLabel"),
    teamLine: str("teamLine"),
    footer: str("footer"),
    footerSteps: Array.isArray(t.footerSteps) ? t.footerSteps.map(String).slice(0, 8) : [],
    featuredAgents: Array.isArray(t.featuredAgents)
      ? t.featuredAgents.map((a) => String(a).toLowerCase()).slice(0, 5)
      : [],
    art: {
      avatar: artPath(art.avatar),
      avatarThumb: artPath(art.avatarThumb),
      headerScene: artPath(art.headerScene),
      deskScene: artPath(art.deskScene),
      agents: artMap(art.agents),
      families: artMap(art.families),
    },
    colors,
  };
}

export function themeFile(id) {
  return path.join(THEMES_DIR, safeId(id), "theme.json");
}

export function loadTheme(env = process.env) {
  const file = themeFile(env.RICK_CC_THEME || DEFAULT_THEME_ID);
  const fallbackFile = themeFile(DEFAULT_THEME_ID);
  for (const f of [file, fallbackFile]) {
    if (!existsSync(f)) continue;
    try {
      return normalizeTheme(JSON.parse(readFileSync(f, "utf8").replace(/^﻿/, "")));
    } catch {
      /* try the default theme */
    }
  }
  return normalizeTheme(FALLBACK);
}

/**
 * /theme.css: the theme's colors and scene art as CSS variables.
 * Served as a file because the page CSP allows no inline styles.
 */
export function themeStylesheet(theme) {
  const vars = COLOR_KEYS.map((k) => `  --${k}: ${theme.colors[k]};`);
  if (theme.art.headerScene) vars.push(`  --scene-header: url("${theme.art.headerScene}");`);
  if (theme.art.deskScene) vars.push(`  --scene-desk: url("${theme.art.deskScene}");`);
  return `/* Theme ${theme.id} */\n:root {\n${vars.join("\n")}\n}\n`;
}

/** Agent art: the theme's own portrait, else its family image, else none. */
export function themeAgentArt(theme, specialistId, family) {
  const id = String(specialistId || "").toLowerCase();
  return theme.art.agents[id] || theme.art.families[String(family || "").toLowerCase()] || "";
}
