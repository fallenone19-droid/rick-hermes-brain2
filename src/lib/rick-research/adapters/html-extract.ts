/**
 * HTML / plain-text extraction for PAGE_FETCH (Stage 4).
 * Uses node-html-parser for structure; regex strip only as last-resort fallback.
 */
import { parse } from "node-html-parser";
import {
  PAGE_FETCH_MAX_TEXT_CHARS,
  PAGE_FETCH_MIN_USEFUL_CHARS,
} from "@/lib/rick-research/adapters/page-fetch-types";

const BOILERPLATE_TAGS = new Set([
  "script",
  "style",
  "noscript",
  "iframe",
  "svg",
  "canvas",
  "template",
  "nav",
  "footer",
  "header",
  "aside",
  "form",
]);

function decodeBasicEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    });
}

export function normalizeExtractedText(raw: string): string {
  let t = decodeBasicEntities(raw);
  t = t.replace(/\u00a0/g, " ");
  t = t.replace(/[ \t]+\n/g, "\n");
  t = t.replace(/\n{3,}/g, "\n\n");
  t = t.replace(/[ \t]{2,}/g, " ");
  return t.trim();
}

/** Last-resort strip — only if parser path fails. */
export function regexStripHtmlFallback(html: string): string {
  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  return normalizeExtractedText(stripped);
}

export type HtmlExtractResult = {
  title?: string;
  text: string;
  textLength: number;
  truncated: boolean;
  method: "node-html-parser" | "plain" | "regex-fallback";
};

function gatherTextFromRoot(root: ReturnType<typeof parse>): string {
  // Remove boilerplate nodes
  for (const tag of BOILERPLATE_TAGS) {
    for (const el of root.querySelectorAll(tag)) {
      el.remove();
    }
  }
  // Prefer main/article if present
  const main =
    root.querySelector("main") ||
    root.querySelector("article") ||
    root.querySelector("[role=main]") ||
    root.querySelector("body") ||
    root;

  const chunks: string[] = [];
  const walk = (node: {
    nodeType: number;
    rawTagName?: string;
    text?: string;
    childNodes?: unknown[];
  }) => {
    if (!node) return;
    // TEXT_NODE
    if (node.nodeType === 3) {
      const t = (node.text ?? "").trim();
      if (t) chunks.push(t);
      return;
    }
    const tag = (node.rawTagName ?? "").toLowerCase();
    if (BOILERPLATE_TAGS.has(tag)) return;
    if (tag === "br") {
      chunks.push("\n");
      return;
    }
    const block = new Set([
      "p",
      "div",
      "section",
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "li",
      "ul",
      "ol",
      "blockquote",
      "tr",
    ]);
    if (block.has(tag)) chunks.push("\n");
    for (const child of (node.childNodes as typeof node[]) ?? []) {
      walk(child);
    }
    if (block.has(tag)) chunks.push("\n");
  };

  walk(main as never);
  return normalizeExtractedText(chunks.join(" "));
}

export function extractFromHtml(
  html: string,
  maxChars = PAGE_FETCH_MAX_TEXT_CHARS,
): HtmlExtractResult {
  try {
    const root = parse(html, {
      lowerCaseTagName: true,
      comment: false,
      blockTextElements: {
        script: true,
        style: true,
        noscript: true,
      },
    });
    const titleEl = root.querySelector("title");
    const title = titleEl?.text ? normalizeExtractedText(titleEl.text) : undefined;
    let text = gatherTextFromRoot(root);
    let truncated = false;
    if (text.length > maxChars) {
      text = text.slice(0, maxChars);
      truncated = true;
    }
    return {
      title: title || undefined,
      text,
      textLength: text.length,
      truncated,
      method: "node-html-parser",
    };
  } catch {
    let text = regexStripHtmlFallback(html);
    let truncated = false;
    if (text.length > maxChars) {
      text = text.slice(0, maxChars);
      truncated = true;
    }
    return {
      text,
      textLength: text.length,
      truncated,
      method: "regex-fallback",
    };
  }
}

export function extractFromPlainText(
  body: string,
  maxChars = PAGE_FETCH_MAX_TEXT_CHARS,
): HtmlExtractResult {
  let text = normalizeExtractedText(body);
  let truncated = false;
  if (text.length > maxChars) {
    text = text.slice(0, maxChars);
    truncated = true;
  }
  return {
    text,
    textLength: text.length,
    truncated,
    method: "plain",
  };
}

export function isUsefulText(text: string): boolean {
  return normalizeExtractedText(text).length >= PAGE_FETCH_MIN_USEFUL_CHARS;
}

export function isHtmlContentType(ct: string | null | undefined): boolean {
  if (!ct) return false;
  const base = ct.split(";")[0]?.trim().toLowerCase() ?? "";
  return base === "text/html" || base === "application/xhtml+xml";
}

export function isPlainTextContentType(ct: string | null | undefined): boolean {
  if (!ct) return false;
  const base = ct.split(";")[0]?.trim().toLowerCase() ?? "";
  return (
    base === "text/plain" ||
    base === "text/markdown" ||
    base === "text/csv" ||
    base === "application/json"
  );
}

export function isUnsupportedContentType(ct: string | null | undefined): boolean {
  if (!ct) return false;
  const base = ct.split(";")[0]?.trim().toLowerCase() ?? "";
  if (isHtmlContentType(ct) || isPlainTextContentType(ct)) return false;
  // Unknown text/* — allow attempt
  if (base.startsWith("text/")) return false;
  return true;
}
