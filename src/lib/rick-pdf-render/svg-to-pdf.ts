/**
 * Render the SVG subset our page generators write (rect, circle, line, path M/L/H/V/Z, text)
 * into a valid vector PDF. Synchronous, no dependencies.
 * Anything outside the subset throws, so a page can never silently turn into a blank or a label.
 */

export type PdfPageSize = { width: number; height: number };

/** Helvetica advance widths per 1000 em for ASCII 32..126. */
const HELV = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];

export function helveticaWidth(text: string, fontSize: number): number {
  let w = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 63;
    w += c >= 32 && c <= 126 ? HELV[c - 32] : 556;
  }
  return (w * fontSize) / 1000;
}

/** Greedy word wrap using real Helvetica widths. */
export function wrapLines(text: string, fontSize: number, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (line && helveticaWidth(next, fontSize) > maxWidth) {
      lines.push(line);
      line = w;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** WinAnsi byte for the few non-ASCII characters we use. */
const WINANSI: Record<string, number> = {
  "—": 0x97, // em dash
  "–": 0x96, // en dash
  "‘": 0x91,
  "’": 0x92,
  "“": 0x93,
  "”": 0x94,
  "•": 0x95,
  "·": 0xb7,
};

function pdfString(text: string): string {
  let out = "";
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 63;
    let byte: number;
    if (code >= 32 && code <= 126) byte = code;
    else if (WINANSI[ch] !== undefined) byte = WINANSI[ch];
    else byte = 63; // "?"
    if (byte === 0x28 || byte === 0x29 || byte === 0x5c) out += "\\" + String.fromCharCode(byte);
    else if (byte >= 32 && byte <= 126) out += String.fromCharCode(byte);
    else out += "\\" + byte.toString(8).padStart(3, "0");
  }
  return `(${out})`;
}

function unescapeXml(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([a-zA-Z][a-zA-Z0-9:-]*)="([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tag))) out[m[1]] = m[2];
  return out;
}

/** Required numeric attribute: a missing one is a bug in the page generator, never a silent zero. */
function req(a: Record<string, string>, name: string, tag: string): number {
  if (a[name] === undefined) throw new Error(`SVG <${tag}> is missing required attribute "${name}"`);
  return num(a[name]);
}

function num(v: string | undefined, fallback = 0): number {
  if (v === undefined || v === "") return fallback;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`SVG number not supported: ${v}`);
  return n;
}

const NAMED_COLORS: Record<string, string> = { black: "#000000", white: "#ffffff", red: "#ff0000" };

/** Returns "r g b" in 0..1, or null for none. */
function color(v: string | undefined): string | null {
  if (v === undefined) return "0 0 0";
  const c = v.trim().toLowerCase();
  if (c === "none" || c === "transparent") return null;
  const named = NAMED_COLORS[c];
  const hex = named ?? c;
  const m3 = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(hex);
  const m6 = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(hex);
  let r: number, g: number, b: number;
  if (m3) {
    r = parseInt(m3[1] + m3[1], 16);
    g = parseInt(m3[2] + m3[2], 16);
    b = parseInt(m3[3] + m3[3], 16);
  } else if (m6) {
    r = parseInt(m6[1], 16);
    g = parseInt(m6[2], 16);
    b = parseInt(m6[3], 16);
  } else {
    throw new Error(`SVG color not supported: ${v}`);
  }
  const f = (n: number) => (n / 255).toFixed(3);
  return `${f(r)} ${f(g)} ${f(b)}`;
}

const f2 = (n: number) => (Math.round(n * 100) / 100).toString();

function paintOp(fill: string | null, stroke: string | null): string | null {
  if (fill && stroke) return "B";
  if (fill) return "f";
  if (stroke) return "S";
  return null;
}

function colorOps(fill: string | null, stroke: string | null, strokeWidth: number): string[] {
  const ops: string[] = [];
  if (fill) ops.push(`${fill} rg`);
  if (stroke) ops.push(`${stroke} RG`, `${f2(strokeWidth)} w`);
  return ops;
}

function pathOps(d: string): string[] {
  const bad = /[^MLHVZ\d\s.,eE+-]/.exec(d);
  if (bad) throw new Error(`SVG path command not supported: ${bad[0]}`);
  const tokens = d.match(/[MLHVZmlhvz]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const ops: string[] = [];
  let i = 0;
  let cx = 0;
  let cy = 0;
  let cmd = "";
  const read = () => {
    const t = tokens[i++];
    if (t === undefined) throw new Error("SVG path ended early");
    return Number(t);
  };
  while (i < tokens.length) {
    const t = tokens[i];
    if (/^[A-Za-z]$/.test(t)) {
      cmd = t;
      i++;
      if (cmd === "Z" || cmd === "z") ops.push("h");
      continue;
    }
    switch (cmd) {
      case "M":
        cx = read();
        cy = read();
        ops.push(`${f2(cx)} ${f2(-cy)} m`);
        cmd = "L";
        break;
      case "L":
        cx = read();
        cy = read();
        ops.push(`${f2(cx)} ${f2(-cy)} l`);
        break;
      case "H":
        cx = read();
        ops.push(`${f2(cx)} ${f2(-cy)} l`);
        break;
      case "V":
        cy = read();
        ops.push(`${f2(cx)} ${f2(-cy)} l`);
        break;
      default:
        throw new Error(`SVG path command not supported: ${cmd || t}`);
    }
  }
  return ops;
}

/** Content stream for one SVG page. Coordinates are flipped so (0,0) is top-left like SVG. */
/** "stretch" maps the SVG onto the page (the page and SVG share a shape). "contain" keeps the shape and centres it, for a different paper size (A4 from a Letter design). */
export type PdfFit = "stretch" | "contain";

export function svgToContentStream(svg: string, size: PdfPageSize, fit: PdfFit = "stretch"): string {
  const vb = /viewBox="([^"]+)"/.exec(svg);
  const [vx, vy, vw, vh] = vb ? vb[1].trim().split(/\s+/).map(Number) : [0, 0, size.width, size.height];
  if (![vx, vy, vw, vh].every(Number.isFinite) || vw <= 0 || vh <= 0) throw new Error("SVG viewBox invalid");
  // Map viewBox to the page, then flip y (PDF origin is bottom-left).
  let sx = size.width / vw;
  let sy = size.height / vh;
  let offX = 0;
  let offY = 0;
  if (fit === "contain") {
    const k = Math.min(sx, sy);
    offX = (size.width - vw * k) / 2;
    offY = (size.height - vh * k) / 2;
    sx = k;
    sy = k;
  }
  const ops: string[] = ["q", `${f2(sx)} 0 0 ${f2(sy)} ${f2(offX - vx * sx)} ${f2(size.height - offY - vy * sy)} cm`];

  const body = svg.replace(/<\?xml[^>]*\?>/, "").replace(/<svg[^>]*>/, "").replace(/<\/svg>/, "");
  const elementRe = /<(rect|circle|line|path|text)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/text>)/g;
  let m: RegExpExecArray | null;
  let seen = 0;
  while ((m = elementRe.exec(body))) {
    seen++;
    const [, tag, rawAttrs, inner] = m;
    const a = attrs(rawAttrs);
    const strokeWidth = num(a["stroke-width"], 1);
    if (tag === "text") {
      const fontSize = num(a["font-size"], 12);
      const content = unescapeXml((inner ?? "").replace(/<[^>]+>/g, ""));
      if (!content.trim()) continue;
      const fill = color(a.fill);
      const stroke = a.stroke ? color(a.stroke) : null;
      let x = req(a, "x", "text");
      const y = req(a, "y", "text");
      const anchor = a["text-anchor"] ?? "start";
      const w = helveticaWidth(content, fontSize);
      if (anchor === "middle") x -= w / 2;
      else if (anchor === "end") x -= w;
      const mode = fill && stroke ? 2 : stroke ? 1 : 0;
      ops.push("q", ...colorOps(fill, stroke, strokeWidth));
      ops.push("BT", `/F1 ${f2(fontSize)} Tf`, `${mode} Tr`, `1 0 0 1 ${f2(x)} ${f2(-y)} Tm`, `${pdfString(content)} Tj`, "ET", "Q");
      continue;
    }
    const fill = color(a.fill);
    const stroke = a.stroke ? color(a.stroke) : null;
    ops.push("q", ...colorOps(fill, stroke, strokeWidth));
    if (tag === "rect") {
      const op = paintOp(fill, stroke);
      const rx = req(a, "x", tag);
      const ry = req(a, "y", tag);
      const rw = req(a, "width", tag);
      const rh = req(a, "height", tag);
      if (op) ops.push(`${f2(rx)} ${f2(-ry - rh)} ${f2(rw)} ${f2(rh)} re`, op);
    } else if (tag === "line") {
      const x1 = req(a, "x1", tag);
      const y1 = req(a, "y1", tag);
      const x2 = req(a, "x2", tag);
      const y2 = req(a, "y2", tag);
      if (stroke) ops.push(`${f2(x1)} ${f2(-y1)} m`, `${f2(x2)} ${f2(-y2)} l`, "S");
    } else if (tag === "circle") {
      const cx = req(a, "cx", tag);
      const cy = -req(a, "cy", tag);
      const r = req(a, "r", tag);
      const k = 0.5522847498 * r;
      const op = paintOp(fill, stroke);
      if (op) {
        ops.push(
          `${f2(cx + r)} ${f2(cy)} m`,
          `${f2(cx + r)} ${f2(cy + k)} ${f2(cx + k)} ${f2(cy + r)} ${f2(cx)} ${f2(cy + r)} c`,
          `${f2(cx - k)} ${f2(cy + r)} ${f2(cx - r)} ${f2(cy + k)} ${f2(cx - r)} ${f2(cy)} c`,
          `${f2(cx - r)} ${f2(cy - k)} ${f2(cx - k)} ${f2(cy - r)} ${f2(cx)} ${f2(cy - r)} c`,
          `${f2(cx + k)} ${f2(cy - r)} ${f2(cx + r)} ${f2(cy - k)} ${f2(cx + r)} ${f2(cy)} c`,
          "h",
          op,
        );
      }
    } else if (tag === "path") {
      const op = paintOp(fill, stroke);
      if (op) ops.push(...pathOps(a.d ?? ""), op);
    }
    ops.push("Q");
  }
  const tagCount = (body.match(/<(?!\/)[a-zA-Z]/g) ?? []).length;
  if (tagCount !== seen) throw new Error(`SVG has ${tagCount - seen} element(s) outside the supported subset`);
  ops.push("Q");
  return ops.join("\n");
}

/**
 * Assemble a valid PDF 1.4 (correct object ids, xref offsets, trailer) from content streams.
 * Object layout: 1 Catalog, 2 Pages, 3 Font, then (page, content) pairs.
 */
export function assemblePdf(contentStreams: string[], size: PdfPageSize, info?: { title?: string }): Buffer {
  if (contentStreams.length === 0) throw new Error("A PDF needs at least one page");
  const objs: string[] = [];
  const pageIds: number[] = [];
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  let next = 4;
  const parts: { id: number; body: string }[] = [];
  for (const stream of contentStreams) {
    const pageId = next++;
    const contentId = next++;
    pageIds.push(pageId);
    parts.push({
      id: pageId,
      body: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${size.width} ${size.height}] /Contents ${contentId} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`,
    });
    parts.push({ id: contentId, body: `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream` });
  }
  objs[2] = `<< /Type /Pages /Kids [ ${pageIds.map((id) => `${id} 0 R`).join(" ")} ] /Count ${pageIds.length} >>`;
  for (const p of parts) objs[p.id] = p.body;
  let infoId = 0;
  if (info?.title) {
    infoId = next++;
    objs[infoId] = `<< /Title ${pdfString(info.title)} /Producer (Rick svg-to-pdf) >>`;
  }

  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let id = 1; id < next; id++) {
    offsets[id] = Buffer.byteLength(out, "latin1");
    out += `${id} 0 obj\n${objs[id]}\nendobj\n`;
  }
  const xrefAt = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${next}\n0000000000 65535 f \n`;
  for (let id = 1; id < next; id++) out += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${next} /Root 1 0 R${infoId ? ` /Info ${infoId} 0 R` : ""} >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

export function svgPagesToPdf(svgs: string[], size: PdfPageSize, info?: { title?: string; fit?: PdfFit }): Buffer {
  return assemblePdf(
    svgs.map((s) => svgToContentStream(s, size, info?.fit ?? "stretch")),
    size,
    info,
  );
}
