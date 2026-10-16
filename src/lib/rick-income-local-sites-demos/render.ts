import { OWNED_AUDIENCE_CTA_MARKER } from "../rick-income-owned-audience/contracts";
import { activeOwnedAudienceList } from "../rick-income-owned-audience/cta";
import type { LocalSiteProspect } from "./types.js";

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderStyles(p: LocalSiteProspect): string {
  const { primary, accent, surface, text } = p.brand;
  return `/* Demo site — design preview only. Generated; do not edit by hand. */
:root {
  --primary: ${primary};
  --accent: ${accent};
  --surface: ${surface};
  --text: ${text};
  --muted: color-mix(in srgb, var(--text) 65%, var(--surface));
  --radius: 12px;
  --max: 1080px;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, Ubuntu, sans-serif;
  color: var(--text);
  background: var(--surface);
  line-height: 1.55;
}
.preview-banner {
  background: #1e293b;
  color: #f8fafc;
  text-align: center;
  padding: 0.55rem 1rem;
  font-size: 0.875rem;
}
.wrap { max-width: var(--max); margin: 0 auto; padding: 0 1.25rem; }
header.site-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 1.25rem 0;
  border-bottom: 1px solid color-mix(in srgb, var(--text) 12%, transparent);
}
.brand { font-weight: 700; font-size: 1.15rem; color: var(--primary); text-decoration: none; }
.nav { display: flex; gap: 1rem; flex-wrap: wrap; }
.nav a { color: var(--text); text-decoration: none; font-size: 0.95rem; }
.nav a:hover { color: var(--primary); }
.hero {
  padding: 3rem 0 2.5rem;
  display: grid;
  gap: 1.5rem;
}
@media (min-width: 768px) {
  .hero { grid-template-columns: 1.2fr 0.8fr; align-items: center; }
}
.hero h1 { font-size: clamp(1.75rem, 4vw, 2.6rem); line-height: 1.15; margin: 0 0 0.75rem; }
.lede { font-size: 1.1rem; color: var(--muted); margin: 0 0 1.25rem; }
.cta-row { display: flex; flex-wrap: wrap; gap: 0.75rem; }
.btn {
  display: inline-block;
  padding: 0.65rem 1.1rem;
  border-radius: var(--radius);
  font-weight: 600;
  text-decoration: none;
  border: 2px solid transparent;
}
.btn-primary { background: var(--primary); color: #fff; }
.btn-outline { border-color: var(--primary); color: var(--primary); background: transparent; }
.hero-card {
  background: #fff;
  border-radius: var(--radius);
  padding: 1.25rem;
  box-shadow: 0 12px 40px color-mix(in srgb, var(--primary) 18%, transparent);
}
.hero-card strong { display: block; font-size: 0.85rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); }
.hero-card p { margin: 0.35rem 0 0; font-size: 1.05rem; }
.hero-card .spaced { margin-top: 1rem; }
section { padding: 2.5rem 0; }
section h2 { margin: 0 0 1rem; font-size: 1.5rem; color: var(--primary); }
.grid {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
}
.card {
  background: #fff;
  border-radius: var(--radius);
  padding: 1.1rem 1.15rem;
  border: 1px solid color-mix(in srgb, var(--text) 10%, transparent);
}
.card h3 { margin: 0 0 0.4rem; font-size: 1.05rem; }
.card p { margin: 0; color: var(--muted); font-size: 0.95rem; }
.contact {
  background: color-mix(in srgb, var(--primary) 8%, var(--surface));
  border-radius: var(--radius);
  padding: 1.5rem;
}
.contact label { display: block; font-size: 0.85rem; margin-bottom: 0.25rem; }
.contact input, .contact textarea {
  width: 100%;
  padding: 0.5rem 0.65rem;
  border: 1px solid color-mix(in srgb, var(--text) 20%, transparent);
  border-radius: 8px;
  margin-bottom: 0.75rem;
  font: inherit;
}
.contact button {
  background: var(--accent);
  color: #111;
  border: none;
  padding: 0.65rem 1.2rem;
  border-radius: var(--radius);
  font-weight: 600;
  cursor: not-allowed;
  opacity: 0.85;
}
footer {
  padding: 2rem 0 2.5rem;
  font-size: 0.85rem;
  color: var(--muted);
  border-top: 1px solid color-mix(in srgb, var(--text) 10%, transparent);
}
`;
}

export function renderIndexHtml(p: LocalSiteProspect): string {
  const name = escapeHtml(p.displayName);
  const trade = escapeHtml(p.trade);
  const headline = escapeHtml(p.heroHeadline);
  const tagline = escapeHtml(p.tagline);
  const region = escapeHtml(p.cityRegion);
  const phone = escapeHtml(p.phoneDisplay);
  const services = p.services
    .map(
      (s) =>
        `<article class="card"><h3>${escapeHtml(s.title)}</h3><p>${escapeHtml(s.blurb)}</p></article>`,
    )
    .join("\n        ");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <meta name="robots" content="noindex, nofollow"/>
  <meta name="description" content="Design preview for a ${trade} business website replacement concept."/>
  <title>${name} — website preview</title>
  <link rel="stylesheet" href="styles.css"/>
</head>
<body>
  <p class="preview-banner" role="status">Design preview only — not a live business site. No outreach or form submissions.</p>
  <div class="wrap">
    <header class="site-header">
      <a class="brand" href="index.html">${name}</a>
      <nav class="nav" aria-label="Primary">
        <a href="#services">Services</a>
        <a href="#contact">Contact</a>
      </nav>
    </header>
    <section class="hero">
      <div>
        <h1>${headline}</h1>
        <p class="lede">${tagline}</p>
        <div class="cta-row">
          <a class="btn btn-primary" href="#contact">Request a quote</a>
          <a class="btn btn-outline" href="tel:${phone.replace(/\D/g, "")}">${phone}</a>
        </div>
      </div>
      <div class="hero-card" aria-label="Service area">
        <strong>Serving</strong>
        <p>${region}</p>
        <strong class="spaced">Trade</strong>
        <p>${trade}</p>
      </div>
    </section>
    <section id="services">
      <h2>What we do</h2>
      <div class="grid">
        ${services}
      </div>
    </section>
    <section id="contact">
      <h2>Get in touch</h2>
      <div class="contact">
        <p>Demo contact form — disabled in preview builds.</p>
        <form action="#" method="get" aria-disabled="true">
          <label for="name">Name</label>
          <input id="name" name="name" type="text" autocomplete="name" disabled/>
          <label for="email">Email</label>
          <input id="email" name="email" type="email" autocomplete="email" disabled/>
          <label for="msg">Message</label>
          <textarea id="msg" name="message" rows="4" disabled></textarea>
          <button type="button" disabled>Send (preview)</button>
        </form>
      </div>
    </section>
    <footer>
      <p>${name} — confidential design preview. Prospect id ${escapeHtml(p.prospectId)}.</p>
      ${(() => {
        const list = activeOwnedAudienceList();
        return list ? `<p class="list-cta">Sign up: <a href="${escapeHtml(list.signupUrl)}">${escapeHtml(list.displayName)}</a> · ${OWNED_AUDIENCE_CTA_MARKER}</p>` : "";
      })()}
    </footer>
  </div>
</body>
</html>
`;
}
