/** The Studio tab: open the editor, a Create panel, the queue, and a gallery with downloads. Plain English. */
import { escapeHtml as esc } from "./html.js";
import { STATUS_TEXT, STUDIO_SIZES } from "./studio.js";

function when(iso) {
  try {
    return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  } catch {
    return String(iso || "");
  }
}

function jobSummary(j) {
  const what = j.kind === "video" ? `${j.seconds}s video` : "image";
  return `${what} · ${j.mode === "best" ? "Best" : "Quick"} · ${j.width}x${j.height}`;
}

function queueRow(j) {
  const cls = j.status === "failed" ? "bad" : j.status === "done" ? "ok" : "warn";
  const extra =
    j.status === "failed" && j.error
      ? `<p class="ns-note bad">${esc(String(j.error).slice(0, 200))}</p>`
      : j.status === "running" && Array.isArray(j.stages)
        ? `<p class="ns-meta">${esc(j.stages.map((s) => `${s.name}: ${s.status}`).join(" · "))}</p>`
        : "";
  return `<article class="dash-card ns-item" data-studio-job="${esc(j.id)}" data-status="${esc(j.status)}">
    <h2>${esc(j.prompt)}</h2>
    <p class="ns-meta"><span class="badge ${cls}">${esc(STATUS_TEXT[j.status] || j.status)}</span> ${esc(jobSummary(j))} · ${esc(when(j.createdAt))}${j.requestedBy === "chat" ? " · from Rick chat" : ""}</p>
    ${extra}
  </article>`;
}

function galleryCard(j) {
  const mock = j.result?.mock ? `<p class="ns-note warn">Placeholder: this is a test file, not a real ${esc(j.kind)}. Real ones come after the GPU PC is ready.</p>` : "";
  return `<article class="dash-card ns-item" data-studio-done="${esc(j.id)}">
    <h2>${esc(j.prompt)}</h2>
    <p class="ns-meta">${esc(jobSummary(j))} · ${esc(when(j.finishedAt || j.updatedAt))}</p>
    ${mock}
    <p><a class="btn" href="/studio/file/${esc(j.id)}">Download</a></p>
  </article>`;
}

function sizeOptions(kind) {
  return Object.entries(STUDIO_SIZES[kind])
    .map(([k, v]) => `<option value="${esc(k)}">${esc(v.label)} (${v.width}x${v.height})</option>`)
    .join("");
}

export function studioPageHtml({ jobs, gallery, gpu, csrf, editorUrl, notice }) {
  const active = jobs.filter((j) => j.status !== "done");
  const recentDone = gallery.slice(0, 24);
  return `<h1>Studio</h1>
    <p class="lede">Make videos and images for yourself, or let Rick make them for his work. Everything you make here is private and never posted anywhere.</p>
    ${notice ? `<p class="ns-note ok" role="status">${esc(notice)}</p>` : ""}
    <section class="dash-card" data-studio-gpu="${gpu.ready ? "ready" : "waiting"}">
      <h2>Is the GPU ready?</h2>
      <p class="ns-meta"><span class="badge ${gpu.ready ? "ok" : "warn"}">${gpu.ready ? "Ready" : "Waiting for GPU"}</span> ${esc(gpu.text)}</p>
    </section>
    <section class="dash-card">
      <h2>Edit a video</h2>
      <p class="ns-meta">Rick Studio is the editor: cut, add captions, voice and music, export for YouTube or Shorts. Works without the GPU.</p>
      <p>${editorUrl ? `<a class="btn" href="${esc(editorUrl)}" target="_blank" rel="noopener">Open Rick Studio</a>` : `<span class="ns-meta">Open Rick Studio from the Start menu or the Desktop shortcut (see the install steps).</span>`}</p>
    </section>
    <section class="dash-card">
      <h2>Create</h2>
      <form method="post" action="/studio/create" class="form" data-studio-create="1">
        <input type="hidden" name="csrf" value="${esc(csrf)}"/>
        <label>What do you want? <textarea name="prompt" rows="3" maxlength="800" required placeholder="A red fox walking through fresh snow at sunrise"></textarea></label>
        <label>Type
          <select name="kind">
            <option value="video">Video (Wan 2.2)</option>
            <option value="image">Image (FLUX.1 schnell)</option>
          </select>
        </label>
        <label>Video size <select name="size_video">${sizeOptions("video")}</select></label>
        <label>Image size <select name="size_image">${sizeOptions("image")}</select></label>
        <label>Video length in seconds <input name="seconds" type="number" min="1" max="10" step="1" value="5"/></label>
        <label>Quality
          <select name="mode">
            <option value="quick">Quick: a fast draft</option>
            <option value="best">Best: draft, pick the best, final render, sharpen</option>
          </select>
        </label>
        <button class="btn" type="submit">Generate</button>
      </form>
    </section>
    <section><h2>In line</h2>${active.length ? active.map(queueRow).join("") : "<p>Nothing waiting.</p>"}</section>
    <section><h2>Gallery</h2>${recentDone.length ? recentDone.map(galleryCard).join("") : "<p>Nothing made yet.</p>"}</section>`;
}
