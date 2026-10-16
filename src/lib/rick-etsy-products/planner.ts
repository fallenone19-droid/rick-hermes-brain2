/**
 * Undated weekly planner: cover, how-to, year at a glance, 12 monthly overviews, 52 weekly spreads, notes and dot-grid pages.
 * Designed on US Letter (612 x 792); the A4 file is the same pages scaled to fit and centred.
 */
import { PAL, band, box, circle, line, poly, rect, ruled, svgPage, text } from "./svg-kit";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function cover(): string {
  const body = [
    rect(0, 0, 612, 300, { fill: PAL.green }),
    circle(470, 150, 92, { fill: PAL.clay }),
    circle(430, 170, 52, { fill: PAL.sand }),
    poly([[0, 300], [180, 300], [90, 200]], PAL.gold),
    rect(36, 36, 8, 90, { fill: PAL.sand }),
    text(306, 400, "Undated Weekly Planner", { size: 36, anchor: "middle", bold: true }),
    text(306, 436, "52 weekly spreads  ·  12 monthly overviews", { size: 15, anchor: "middle", fill: PAL.soft }),
    line(206, 462, 406, 462, { stroke: PAL.clay, sw: 2 }),
    text(306, 500, "Start any week of the year. Monday start. Print at home.", { size: 13, anchor: "middle", fill: PAL.soft }),
    text(306, 524, "US Letter and A4 files included.", { size: 13, anchor: "middle", fill: PAL.soft }),
    text(306, 740, "Personal use only. Not for resale.", { size: 10, anchor: "middle", fill: PAL.soft }),
  ];
  return svgPage(body.join("\n"));
}

function howTo(): string {
  const steps = [
    "1. Print the pages you want. Use the US Letter file on 8.5 x 11 in paper, or the A4 file on A4 paper.",
    "2. Punch holes or use a clipboard, a binder or a disc-bound planner.",
    "3. Start with Year at a Glance: write each month and your big dates.",
    "4. Fill in one Monthly Overview at the start of each month: dates, goals, notes.",
    "5. Fill in a Weekly Spread each Monday: top 3 priorities first, then each day.",
    "6. Tick the boxes as you go. Move anything unfinished to next week.",
    "7. Use the lined and dotted pages at the back for notes, lists and sketches.",
  ];
  const body = [band("How to use this planner"), ...steps.map((s, i) => text(48, 110 + i * 46, s, { size: 12.5 })), rect(48, 460, 516, 220, { stroke: PAL.grid, sw: 1 }), text(60, 484, "Tips", { size: 14, bold: true, fill: PAL.green }), text(60, 512, "Print one week at a time to save ink. Print the weekly spreads double-sided to keep", { size: 11.5, fill: PAL.soft }), text(60, 530, "a week on each side of one sheet. The pages are undated so you can start in any month", { size: 11.5, fill: PAL.soft }), text(60, 548, "and reuse them every year. Reprint any page you run out of.", { size: 11.5, fill: PAL.soft })];
  return svgPage(body.join("\n"));
}

function yearAtAGlance(): string {
  const parts = [band("Year at a Glance", "Year: ______")];
  for (let i = 0; i < 12; i++) {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = 36 + col * 178;
    const y = 76 + row * 168;
    parts.push(rect(x, y, 166, 156, { stroke: PAL.grid }), rect(x, y, 166, 24, { fill: PAL.sand }), text(x + 8, y + 17, "Month: __________", { size: 11, fill: PAL.ink }), ruled(x + 8, x + 158, y + 48, y + 148, 20));
  }
  return svgPage(parts.join("\n"));
}

function monthly(): string {
  const parts = [band("Monthly Overview", "Month: ______________   Year: ______")];
  const x0 = 36;
  const cw = 77;
  const y0 = 90;
  const ch = 78;
  for (let c = 0; c < 7; c++) {
    parts.push(rect(x0 + c * cw, y0 - 22, cw, 22, { fill: PAL.sand, stroke: PAL.grid }), text(x0 + c * cw + cw / 2, y0 - 7, DAYS[c].slice(0, 3).toUpperCase(), { size: 10, anchor: "middle" }));
  }
  for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) parts.push(rect(x0 + c * cw, y0 + r * ch, cw, ch, { stroke: PAL.grid }));
  const by = y0 + 6 * ch + 24;
  parts.push(rect(36, by, 256, 170, { stroke: PAL.grid }), text(46, by + 18, "Goals this month", { size: 12, bold: true, fill: PAL.green }), ruled(46, 282, by + 44, by + 160, 24));
  parts.push(rect(312, by, 264, 170, { stroke: PAL.grid }), text(322, by + 18, "Notes", { size: 12, bold: true, fill: PAL.green }), ruled(322, 566, by + 44, by + 160, 24));
  return svgPage(parts.join("\n"));
}

function weekly(): string {
  const parts = [band("Weekly Spread", "Week of: ____ / ____ / ______")];
  parts.push(rect(36, 66, 540, 84, { stroke: PAL.grid }), text(46, 86, "Top 3 priorities", { size: 12, bold: true, fill: PAL.green }));
  for (let i = 0; i < 3; i++) parts.push(box(48, 98 + i * 17, 9), line(64, 107 + i * 17, 566, 107 + i * 17, { stroke: PAL.line }));
  for (let d = 0; d < 7; d++) {
    const y = 160 + d * 70;
    parts.push(rect(36, y, 540, 66, { stroke: PAL.grid }), rect(36, y, 74, 66, { fill: PAL.sand, stroke: PAL.grid }), text(73, y + 36, DAYS[d], { size: 11.5, anchor: "middle" }));
    for (let k = 0; k < 3; k++) {
      const ly = y + 18 + k * 18;
      parts.push(box(120, ly - 9, 9), line(136, ly, 566, ly, { stroke: PAL.line }));
    }
  }
  parts.push(rect(36, 656, 540, 100, { stroke: PAL.grid }), text(46, 676, "Notes & wins", { size: 12, bold: true, fill: PAL.green }), ruled(46, 566, 700, 748, 24));
  return svgPage(parts.join("\n"));
}

function lined(title: string): string {
  return svgPage([band(title), ruled(48, 564, 100, 740, 26)].join("\n"));
}

function dotGrid(): string {
  const parts = [band("Dot grid")];
  for (let y = 84; y <= 744; y += 22) for (let x = 48; x <= 564; x += 22) parts.push(circle(x, y, 1, { fill: PAL.soft }));
  return svgPage(parts.join("\n"));
}

export function plannerPages(): string[] {
  const pages: string[] = [cover(), howTo(), yearAtAGlance()];
  for (let i = 0; i < 12; i++) pages.push(monthly());
  for (let i = 0; i < 52; i++) pages.push(weekly());
  for (let i = 0; i < 6; i++) pages.push(lined("Notes"));
  pages.push(dotGrid(), dotGrid());
  return pages;
}
