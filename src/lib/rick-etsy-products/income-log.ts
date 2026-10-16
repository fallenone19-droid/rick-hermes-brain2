/**
 * Freelancer income and expense log: cover, how-to, annual summary, 12 monthly pages (income table, expense table, totals),
 * categories, mileage log, quarterly tax worksheet. Designed on US Letter; A4 is the same pages fitted and centred.
 */
import { PAL, band, line, rect, ruled, svgPage, text } from "./svg-kit";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function table(x: number, y: number, widths: number[], headers: string[], rows: number, rowH = 20): string {
  const parts: string[] = [];
  const total = widths.reduce((a, b) => a + b, 0);
  parts.push(rect(x, y, total, 22, { fill: PAL.sand, stroke: PAL.grid }));
  let cx = x;
  headers.forEach((h, i) => {
    parts.push(text(cx + 6, y + 15, h, { size: 10 }));
    cx += widths[i];
  });
  for (let r = 0; r < rows; r++) parts.push(rect(x, y + 22 + r * rowH, total, rowH, { stroke: PAL.grid }));
  cx = x;
  for (let i = 0; i < widths.length - 1; i++) {
    cx += widths[i];
    parts.push(line(cx, y, cx, y + 22 + rows * rowH, { stroke: PAL.grid, sw: 0.75 }));
  }
  return parts.join("\n");
}

function cover(): string {
  return svgPage(
    [
      rect(0, 0, 612, 280, { fill: PAL.blue }),
      rect(60, 70, 150, 150, { fill: PAL.gold }),
      rect(250, 110, 150, 110, { fill: PAL.clay }),
      rect(440, 150, 110, 70, { fill: PAL.sand }),
      text(306, 380, "Freelancer Income & Expense Log", { size: 29, anchor: "middle", bold: true }),
      text(306, 414, "Track every payment, expense, mile and quarter", { size: 14, anchor: "middle", fill: PAL.soft }),
      line(206, 440, 406, 440, { stroke: PAL.clay, sw: 2 }),
      text(306, 478, "12 monthly logs  ·  annual summary  ·  mileage  ·  quarterly tax worksheet", { size: 12, anchor: "middle", fill: PAL.soft }),
      text(306, 740, "Personal use only. Not tax advice.", { size: 10, anchor: "middle", fill: PAL.soft }),
    ].join("\n"),
  );
}

function howTo(): string {
  const steps = [
    "1. Print the pages. Use the US Letter file on 8.5 x 11 in paper, or the A4 file on A4 paper.",
    "2. Write the year on the Annual Summary. Fill in one Monthly Log each month.",
    "3. Income table: write the date, who paid you, what it was for, and the amount received.",
    "4. Expense table: write the date, the vendor, the category (see the Categories page) and the amount.",
    "5. At the end of the month add up each table and copy the totals to the Annual Summary.",
    "6. Log business miles on the Mileage page as you drive.",
    "7. Each quarter, use the Quarterly Worksheet to set money aside. This log is a record, not tax advice:",
    "    check the rules for where you live or ask an accountant.",
  ];
  return svgPage([band("How to use this log"), ...steps.map((s, i) => text(48, 108 + i * 34, s, { size: 12.5 }))].join("\n"));
}

function annual(): string {
  const parts = [band("Annual Summary", "Year: ______")];
  parts.push(table(36, 80, [150, 130, 130, 130], ["Month", "Income", "Expenses", "Net"], 12, 30));
  MONTHS.forEach((m, i) => parts.push(text(42, 80 + 22 + i * 30 + 20, m, { size: 11.5 })));
  parts.push(rect(36, 482, 540, 36, { fill: PAL.sand, stroke: PAL.grid }), text(42, 505, "Year total", { size: 12, bold: true }));
  parts.push(text(36, 560, "Biggest income source: ______________________________", { size: 12 }), text(36, 592, "Biggest expense: ______________________________", { size: 12 }), text(36, 624, "Goal for next year: ______________________________", { size: 12 }));
  return svgPage(parts.join("\n"));
}

function monthlyLog(month: string): string {
  const parts = [band(`${month}`, "Year: ______")];
  parts.push(text(36, 78, "Income", { size: 13, bold: true, fill: PAL.green }));
  parts.push(table(36, 84, [70, 150, 220, 100], ["Date", "From", "For", "Amount"], 11, 20));
  parts.push(rect(36, 330, 540, 22, { fill: PAL.sand, stroke: PAL.grid }), text(446, 345, "Income total", { size: 10.5, anchor: "end" }));
  parts.push(text(36, 380, "Expenses", { size: 13, bold: true, fill: PAL.clay }));
  parts.push(table(36, 386, [70, 150, 220, 100], ["Date", "Vendor", "Category", "Amount"], 11, 20));
  parts.push(rect(36, 632, 540, 22, { fill: PAL.sand, stroke: PAL.grid }), text(446, 647, "Expense total", { size: 10.5, anchor: "end" }));
  parts.push(text(36, 690, "Net for the month (income minus expenses): ______________", { size: 12 }), text(36, 718, "Notes: ", { size: 12 }), ruled(80, 576, 718, 744, 22));
  return svgPage(parts.join("\n"));
}

function categories(): string {
  const cats = ["Software & subscriptions", "Equipment & tools", "Marketing & advertising", "Platform & payment fees", "Home office share", "Internet & phone", "Education & courses", "Professional services", "Travel & meals (check local rules)", "Other"];
  return svgPage([band("Expense Categories"), text(48, 90, "Use the same category names all year so your monthly totals add up. Edit to fit your business.", { size: 11.5, fill: PAL.soft }), ...cats.flatMap((c, i) => [rect(48, 110 + i * 44, 516, 36, { stroke: PAL.grid }), text(60, 133 + i * 44, `${i + 1}.  ${c}`, { size: 12.5 })])].join("\n"));
}

function mileage(): string {
  return svgPage([band("Mileage Log", "Year: ______"), table(36, 70, [74, 190, 120, 70, 86], ["Date", "Purpose / trip", "From - To", "Miles", "Round trip"], 29, 22)].join("\n"));
}

function quarterly(): string {
  const parts = [band("Quarterly Worksheet", "Year: ______")];
  parts.push(table(36, 80, [190, 87, 87, 87, 89], ["", "Q1", "Q2", "Q3", "Q4"], 8, 34));
  ["Income for the quarter", "Expenses for the quarter", "Net (income - expenses)", "Set aside for tax (your %)", "Amount set aside", "Date paid", "Notes", "Reminder"].forEach((l, i) => parts.push(text(42, 80 + 22 + i * 34 + 22, l, { size: 11 })));
  parts.push(text(36, 440, "This worksheet helps you plan. It is not tax advice. Rules and rates differ by country and", { size: 11, fill: PAL.soft }), text(36, 458, "situation: check your local rules or ask an accountant.", { size: 11, fill: PAL.soft }));
  return svgPage(parts.join("\n"));
}

export function incomeLogPages(): string[] {
  return [cover(), howTo(), annual(), ...MONTHS.map(monthlyLog), categories(), mileage(), mileage(), quarterly()];
}
