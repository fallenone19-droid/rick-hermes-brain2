/** Chats with file cards (an image, a PDF, a CSV, markdown and code) so the viewer panel can be checked. */
import zlib from "node:zlib";

function crc32(buf) {
  let c;
  const table = [];
  for (let n = 0; n < 256; n++) {
    c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  let crc = 0xffffffff;
  for (const b of buf) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** A real PNG: a teal gradient with a lighter block, 480x300. */
function png() {
  const w = 480;
  const h = 300;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const i = y * (w * 3 + 1) + 1 + x * 3;
      const block = x > 60 && x < 420 && y > 50 && y < 250;
      raw[i] = block ? 235 : 10 + (y >> 3);
      raw[i + 1] = block ? 245 : 60 + (x >> 3);
      raw[i + 2] = block ? 240 : 80 + (y >> 4);
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

/** A one-page PDF with a title and a few lines. */
function pdf() {
  const lines = ["Activity Book - Dinosaur Mazes", "", "Page 1: Maze (easy)", "Page 2: Word search (10 words)", "Page 3: Crossword with a separate answer key"];
  const text = lines.map((l, i) => `BT /F1 ${i === 0 ? 22 : 14} Tf 60 ${740 - i * 30} Td (${l.replace(/[()\\]/g, "")}) Tj ET`).join("\n");
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out);
}

export default async function seed({ root, pathToFileURL }) {
  const imp = (p) => import(pathToFileURL(`${root}/${p}`).href);
  const { LEGACY_TENANT_BIND_KEY, resolveActiveUserThread, performNewChat } = await imp("lib/chat-threads.js");
  const { insertChatMessage } = await imp("lib/rick-chat.js");
  const { saveChatFile } = await imp("lib/chat-files.js");
  const B = LEGACY_TENANT_BIND_KEY;
  const old = resolveActiveUserThread(B).thread_id;
  insertChatMessage(old, "user", "Etsy listing check for the kids' coloring pack");
  insertChatMessage(old, "assistant", "Two listings are missing tags.");
  performNewChat({ expectedThreadId: old, requireExpectedThreadId: true, userFacingNewChat: true, tenantOpts: {}, auditOpts: {} });

  const f = (name, buf) => saveChatFile({ tenantBindKey: B, name, buffer: buf });
  const shot = f("crossword-page-3.png", png());
  const book = f("dinosaur-mazes-activity-book.pdf", pdf());
  const csv = f("inspector-grades.csv", Buffer.from("PR,Task,Grade,Model\n764,chat streaming,B,Opus 5.5\n765,duplicate gate guard,B,Opus 5.5\n769,coloring book plan,D,Gemini 4 Argon\n772,coloring book plan,B,Opus 5.5\n"));
  const md = f("592-review.md", Buffer.from("# PR 592 review\n\nThe Inspector found **real defects**:\n\n- Interior pages are labels only (6 of 24)\n- The crossword prints its own answers\n\n```python\nprint('rebuild the pages')\n```\n"));
  const py = f("builder.py", Buffer.from("def build_page(n):\n    \"\"\"Return one full puzzle page.\"\"\"\n    return {'page': n, 'cells': 225}\n"));
  const tok = (x) => `[[file:${x.id}|${x.name}]]`;

  const open = resolveActiveUserThread(B).thread_id;
  insertChatMessage(open, "user", `Why did 592 get an F? Here is the page.\n${tok(shot)}`);
  insertChatMessage(open, "assistant", `The Inspector found real defects in 592 (interior pages are labels only). My review is attached, with the book I rebuilt and the grades so far:\n\n${tok(md)}\n${tok(book)}\n${tok(csv)}\n${tok(py)}`);
}
