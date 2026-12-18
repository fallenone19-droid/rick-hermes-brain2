/**
 * The reference libraries (Michael's Rick Skills Program, 2026-10-21): RickVault/07 Knowledge/References/<area>.md, one per skill area.
 * They hold LINKS and Rick's own short notes only. This file is the check that keeps them that way: every entry is an https link with a short note,
 * nothing is listed twice, and every piece of code, every asset and every tool has a license row that Michael's license rule allows (or says "NOT allowed").
 */
import fs from "node:fs";
import path from "node:path";

export const REFERENCE_AREAS = ["coding", "websites", "apps", "books", "video", "games", "security"] as const;
export const MIN_REFERENCES = 15;
export const MAX_NOTE_CHARS = 420;

export type ReferenceEntry = { title: string; url: string; kind: string; note: string };
export type LedgerRow = { item: string; link: string; kind: string; license: string; use: string };

const ENTRY = /^- \[([^\]]+)\]\((\S+)\) \(([^)]+)\)\. (.+)$/;

export function parseReferences(md: string): { entries: ReferenceEntry[]; ledger: LedgerRow[] } {
  const entries: ReferenceEntry[] = [];
  const ledger: LedgerRow[] = [];
  let inLedger = false;
  for (const line of md.split("\n")) {
    if (line.startsWith("## ")) inLedger = /license ledger/i.test(line);
    const m = ENTRY.exec(line);
    if (m && !inLedger) entries.push({ title: m[1]!, url: m[2]!, kind: m[3]!, note: m[4]! });
    if (inLedger && line.startsWith("| ") && !/^\| (Item|---)/.test(line)) {
      const c = line.split("|").slice(1, -1).map((x) => x.trim());
      if (c.length === 5) ledger.push({ item: c[0]!, link: c[1]!, kind: c[2]!, license: c[3]!, use: c[4]! });
    }
  }
  return { entries, ledger };
}

const ALLOWED_LICENSE = /^(MIT|Apache-2\.0|BSD(-\d-Clause)?|ISC|Zlib|Unlicense|CC0(-1\.0)?|OFL-1\.1|Public domain|CC-BY-4\.0|MPL-2\.0 \(unmodified\)|Per (item|track) \(record it\)|Link only[^|]*)/i;
const BANNED = /\b(A?GPL|LGPL|non-?commercial|BUSL|SSPL)\b/i;

/** Problems with one library file (an empty list means it is good). */
export function validateReference(area: string, md: string): string[] {
  const problems: string[] = [];
  const { entries, ledger } = parseReferences(md);
  if (!/^# References:/m.test(md)) problems.push(`${area}: no title line`);
  if (!/## Rules for this library/.test(md)) problems.push(`${area}: the rules section is missing`);
  if (!/Links and Rick's own short notes only/.test(md)) problems.push(`${area}: it does not say it holds links and notes only`);
  if (entries.length < MIN_REFERENCES) problems.push(`${area}: only ${entries.length} references (at least ${MIN_REFERENCES})`);
  const seen = new Set<string>();
  for (const e of entries) {
    if (!/^https:\/\/[^\s]+$/.test(e.url)) problems.push(`${area}: "${e.title}" is not an https link`);
    if (seen.has(e.url)) problems.push(`${area}: ${e.url} is listed twice`);
    seen.add(e.url);
    if (e.note.length < 20) problems.push(`${area}: "${e.title}" has no real note`);
    if (e.note.length > MAX_NOTE_CHARS) problems.push(`${area}: "${e.title}" has a note over ${MAX_NOTE_CHARS} characters (links and short notes only, never pasted text)`);
  }
  const needsLicense = entries.filter((e) => /^(code to read|assets|tool)$/.test(e.kind));
  for (const e of needsLicense) {
    const row = ledger.find((r) => r.link === e.url && r.item === e.title);
    if (!row) { problems.push(`${area}: "${e.title}" is ${e.kind} but has no license row`); continue; }
    const notAllowed = /NOT allowed/i.test(row.license);
    if (BANNED.test(row.license) && !notAllowed) problems.push(`${area}: "${e.title}" has a license Michael's rule does not allow (${row.license}) and is not marked NOT allowed`);
    if (!notAllowed && !ALLOWED_LICENSE.test(row.license) && !/ OR /.test(row.license) && !/\(code\)/.test(row.license)) problems.push(`${area}: "${e.title}" license "${row.license}" is not one the rule lists`);
    if (notAllowed && row.use !== "NO") problems.push(`${area}: "${e.title}" is not allowed but its use column is not NO`);
  }
  return problems;
}

export function validateAllReferences(vaultRoot: string): string[] {
  const out: string[] = [];
  for (const area of REFERENCE_AREAS) {
    const file = path.join(vaultRoot, "07 Knowledge", "References", `${area}.md`);
    if (!fs.existsSync(file)) { out.push(`${area}: ${file} is missing`); continue; }
    out.push(...validateReference(area, fs.readFileSync(file, "utf8")));
  }
  return out;
}
