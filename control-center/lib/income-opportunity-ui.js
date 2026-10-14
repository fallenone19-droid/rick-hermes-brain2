/**
 * Income opportunity engine — SVG score bars (no inline styles).
 */
import { escapeHtml } from "./html.js";
import { DIMENSION_LABELS } from "./income-opportunity-engine-core.js";

/** @param {string} label @param {number} value 0–10 */
export function scoreDimensionSvg(label, value) {
  const v = Math.max(0, Math.min(10, Number(value) || 0));
  const w = Math.max(1, v * 10);
  const safe = escapeHtml(label);
  return `<div class="score-row">
  <span class="score-label">${safe}</span>
  <svg class="score-bar" viewBox="0 0 100 8" role="img" aria-label="${safe} ${v} of 10">
    <rect class="bar-track" width="100" height="8" rx="2"/>
    <rect class="bar-fill" width="${w}" height="8" rx="2"/>
  </svg>
  <span class="score-val">${v.toFixed(1)}</span>
</div>`;
}

/** @param {Record<string, number>} dimensions */
export function dimensionsPanelHtml(dimensions) {
  if (!dimensions) return "";
  const keys = Object.keys(DIMENSION_LABELS);
  return keys
    .map((k) => scoreDimensionSvg(DIMENSION_LABELS[k], dimensions[k]))
    .join("");
}
