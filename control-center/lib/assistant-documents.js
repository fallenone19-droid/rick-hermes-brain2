// read_document ("basic tools to be a normal AI assistant", Michael 2026-12-20): PDF/docx/xlsx text extraction.
// read_file alone can't do this — it just returns raw bytes as text, which is garbage for these binary formats.
// This is control-center's first external npm dependency (pdf-parse, mammoth, exceljs — all license-compliant
// per AGENTS.md: Apache-2.0, BSD-2-Clause, MIT) — see the PR body for the deploy-sync caveat (node_modules may
// not reach the production copy the same way lib/public/server.js do; flagged for Michael, not silently assumed).
import fs from "node:fs";
import { execFile } from "node:child_process";

const SSH_HOST = process.env.RICK_SECURITY_SSH_HOST || process.env.MORTY_SSH_HOST || "rick-3090";
const MAX_CHARS = 40_000;

function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 60_000, maxBuffer: 50 * 1024 * 1024, encoding: "buffer", ...opts }, (err, stdout, stderr) => {
      resolve({ code: err ? (typeof err.code === "number" ? err.code : 1) : 0, stdout, stderr: String(stderr || "") });
    });
  });
}
const shq = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;

async function readBytes(filePath, host) {
  if (host === "3090") {
    const r = await run("ssh", ["-o", "ConnectTimeout=8", "-o", "BatchMode=yes", SSH_HOST, `cat -- ${shq(filePath)}`]);
    if (r.code !== 0) throw new Error((r.stderr || "could not read that file on the 3090").slice(0, 500));
    return r.stdout;
  }
  return fs.readFileSync(filePath);
}

async function extractPdf(buffer) {
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    return result.text || "";
  } finally {
    await parser.destroy();
  }
}

async function extractDocx(buffer) {
  const mammoth = (await import("mammoth")).default;
  const result = await mammoth.extractRawText({ buffer });
  return result.value || "";
}

async function extractXlsx(buffer) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const parts = [];
  wb.eachSheet((sheet) => {
    parts.push(`--- sheet: ${sheet.name} ---`);
    sheet.eachRow((row) => {
      parts.push(row.values.slice(1).map((v) => (v == null ? "" : String(v))).join("\t"));
    });
  });
  return parts.join("\n");
}

export const ASSISTANT_DOCUMENT_TOOLS = [
  {
    type: "function",
    function: {
      name: "read_document",
      description: "Extract plain text from a PDF, Word (.docx) or Excel (.xlsx) file — read_file alone returns garbage for these. Local or the 3090.",
      parameters: {
        type: "object",
        properties: { path: { type: "string" }, host: { type: "string", enum: ["local", "3090"] } },
        required: ["path"],
      },
    },
  },
];

export async function executeAssistantDocumentTool(name, args) {
  if (name !== "read_document") return `error: unknown tool "${name}"`;
  const a = args || {};
  if (typeof a.path !== "string" || !a.path) return "error: path is required";
  const host = a.host === "3090" ? "3090" : "local";
  const ext = (a.path.split(".").pop() || "").toLowerCase();
  if (!["pdf", "docx", "xlsx"].includes(ext)) {
    return `error: read_document only handles pdf/docx/xlsx — for anything else use read_file`;
  }
  let buffer;
  try {
    buffer = await readBytes(a.path, host);
  } catch (e) {
    return `error: ${String(e.message || e).slice(0, 500)}`;
  }
  try {
    const text = ext === "pdf" ? await extractPdf(buffer) : ext === "docx" ? await extractDocx(buffer) : await extractXlsx(buffer);
    return text.slice(0, MAX_CHARS) || "(no extractable text — the file may be scanned images, empty, or password-protected)";
  } catch (e) {
    return `error: couldn't extract text (${String(e.message || e).slice(0, 500)})`;
  }
}
