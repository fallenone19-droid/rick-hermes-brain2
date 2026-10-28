/**
 * Website checks that need only the HTML (no browser): what a visitor and a search engine read first, links and images that exist, labels on form fields, and words that should never
 * ship (placeholder copy). Pure: it gets the file's text and the list of files that exist, and returns facts and misses.
 */
import { parse } from "node-html-parser";

export type PageFacts = {
  file: string;
  title: string;
  description: string;
  lang: string;
  hasViewport: boolean;
  h1Count: number;
  words: number;
  imgs: Array<{ src: string; alt: string | null }>;
  links: Array<{ href: string; text: string }>;
  formFieldsWithoutLabel: number;
  placeholders: string[];
  bytes: number;
};

/** Words and shapes that mean the copy was never written. Matched case-insensitively against the visible text and the title. */
export const PLACEHOLDER_PATTERNS: Array<[RegExp, string]> = [
  [/lorem ipsum|dolor sit amet|consectetur adipiscing/i, "lorem ipsum"],
  [/\bTODO\b|\bTBD\b|\bFIXME\b/, "TODO / TBD / FIXME"],
  [/\byour (company|business|brand|logo|name|text|title|tagline)( name| logo| text)? (here|goes here)\b/i, "\"your ... here\""],
  [/\b(insert|add|replace|enter) (your |the |some )?(text|copy|heading|title|image|logo|description|content)\b/i, "\"insert text here\""],
  [/placeholder (text|image|copy)|sample text|text goes here|click to edit/i, "placeholder text"],
  [/\bexample\.(com|org|net)\b|\byourdomain\b|\bname@email\b|\b555-?0100\b|\b123 main st/i, "example address, domain or phone number"],
];

/** The text a visitor reads: scripts, styles and tags removed, a space where a tag was (so "<h1>a</h1><p>b</p>" is two words), the common entities decoded. */
export function visibleText(html: string): string {
  return html
    .replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;|&#34;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function analyzePage(file: string, html: string): PageFacts {
  const root = parse(html, { comment: false });
  const title = (root.querySelector("title")?.textContent ?? "").replace(/\s+/g, " ").trim();
  const description = (root.querySelector('meta[name="description"]')?.getAttribute("content") ?? "").trim();
  const lang = (root.querySelector("html")?.getAttribute("lang") ?? "").trim();
  const hasViewport = /width\s*=\s*device-width/i.test(root.querySelector('meta[name="viewport"]')?.getAttribute("content") ?? "");
  const h1Count = root.querySelectorAll("h1").length;
  const imgs = root.querySelectorAll("img").map((i) => ({ src: i.getAttribute("src") ?? "", alt: i.getAttribute("alt") ?? null }));
  const links = root.querySelectorAll("a[href]").map((a) => ({ href: a.getAttribute("href") ?? "", text: a.textContent.replace(/\s+/g, " ").trim() }));
  let unlabeled = 0;
  for (const field of root.querySelectorAll("input, select, textarea")) {
    const type = (field.getAttribute("type") ?? "text").toLowerCase();
    if (["hidden", "submit", "button", "reset", "image"].includes(type)) continue;
    const id = field.getAttribute("id");
    const labelled = Boolean(field.getAttribute("aria-label") || field.getAttribute("aria-labelledby") || field.getAttribute("title")) || Boolean(id && root.querySelector(`label[for="${id}"]`)) || Boolean(field.closest("label"));
    if (!labelled) unlabeled += 1;
  }
  const text = visibleText(html);
  const placeholders = PLACEHOLDER_PATTERNS.filter(([re]) => re.test(text) || re.test(title) || re.test(description)).map(([, name]) => name);
  return { file, title, description, lang, hasViewport, h1Count, words: text ? text.split(" ").length : 0, imgs, links, formFieldsWithoutLabel: unlabeled, placeholders, bytes: Buffer.byteLength(html) };
}

export type LinkProblem = { file: string; href: string; why: string };

/** Pure. Internal links and images that point at nothing. `exists(path)` says whether a site-relative file exists (path like "about.html", no leading slash); `ids(file)` the ids on a page. External, mailto, tel and javascript links are not followed. */
export function brokenReferences(pages: readonly PageFacts[], exists: (rel: string) => boolean, ids: (file: string) => ReadonlySet<string>): LinkProblem[] {
  const out: LinkProblem[] = [];
  const dirOf = (f: string) => (f.includes("/") ? f.slice(0, f.lastIndexOf("/") + 1) : "");
  const resolve = (from: string, ref: string): string => {
    const clean = ref.split("#")[0]!.split("?")[0]!;
    const joined = clean.startsWith("/") ? clean.slice(1) : `${dirOf(from)}${clean}`;
    const parts: string[] = [];
    for (const seg of joined.split("/")) {
      if (seg === "" || seg === ".") continue;
      if (seg === "..") parts.pop();
      else parts.push(seg);
    }
    let rel = parts.join("/");
    if (rel === "" || joined.endsWith("/")) rel = rel ? `${rel}/index.html` : "index.html";
    return rel;
  };
  for (const page of pages) {
    for (const link of page.links) {
      const href = link.href.trim();
      if (!href || /^(https?:|mailto:|tel:|sms:|javascript:|data:|\/\/)/i.test(href)) continue;
      if (href.startsWith("#")) {
        const id = href.slice(1);
        if (id && !ids(page.file).has(id)) out.push({ file: page.file, href, why: `no element with id "${id}" on this page` });
        continue;
      }
      const target = resolve(page.file, href);
      if (!exists(target)) out.push({ file: page.file, href, why: `${target} does not exist` });
      else if (href.includes("#")) {
        const id = href.split("#")[1]!;
        if (id && /\.html?$/i.test(target) && !ids(target).has(id)) out.push({ file: page.file, href, why: `no element with id "${id}" in ${target}` });
      }
    }
    for (const img of page.imgs) {
      const src = img.src.trim();
      if (!src) out.push({ file: page.file, href: "(empty src)", why: "an image has no source" });
      else if (!/^(https?:|data:|\/\/)/i.test(src) && !exists(resolve(page.file, src))) out.push({ file: page.file, href: src, why: `image ${resolve(page.file, src)} does not exist` });
    }
  }
  return out;
}

/** The ids on a page (for in-page anchors). */
export function idsOf(html: string): Set<string> {
  const root = parse(html, { comment: false });
  return new Set(root.querySelectorAll("[id]").map((e) => e.getAttribute("id") ?? "").filter(Boolean));
}
