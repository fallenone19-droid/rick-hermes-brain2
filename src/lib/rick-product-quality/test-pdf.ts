/** Test helper: builds small valid PDFs (good pages, label-only pages, other paper sizes) for bar tests. */
/** A real, well-formed PDF built the way inspect-pdf expects: N pages, each drawing `ops` lines plus text. */
export function makePdf(pages: number, opts: { ops?: number; label?: boolean; box?: [number, number]; answerPage?: boolean } = {}): Buffer {
  const [w, h] = opts.box ?? [612, 792];
  const objs: string[] = [];
  const kids: number[] = [];
  const first = 3;
  for (let i = 0; i < pages; i++) {
    const pageId = first + i * 2;
    const contentId = pageId + 1;
    kids.push(pageId);
    let stream = "";
    if (opts.label) stream = `BT (maze p${i + 1}) Tj ET\n0 0 10 10 re\n`;
    else {
      for (let k = 0; k < (opts.ops ?? 20); k++) stream += `${k * 5} 10 m\n${k * 5} 400 l\n`;
      stream += `(${opts.answerPage && i === pages - 1 ? "Answers" : "Puzzle " + (i + 1)}) Tj\n(Solve it) Tj\n`;
    }
    objs[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents ${contentId} 0 R >>`;
    objs[contentId] = `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`;
  }
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${pages} >>`;
  let out = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (let id = 1; id < objs.length; id++) {
    offsets[id] = out.length;
    out += `${id} 0 obj\n${objs[id]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objs.length; id++) out += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}

