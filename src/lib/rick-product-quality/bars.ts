/**
 * Buyer-quality bars: what a paying customer expects, per product type, set from real comparable
 * listings. HARD minimums are checked in code and stop a draft from being APPROVED; SOFT items go to
 * the Supervisor buyer review as things a skeptical buyer would look for.
 *
 * Evidence rule: nothing here is an invented sales figure. Marketplace pages (Etsy 403, Amazon 503) could
 * not be read on 2026-10-15, so the comparables below come from web-search summaries only and none is
 * confirmed to be a top seller. Confirm bestseller status by hand (sort by best-selling and check the badge)
 * before relying on a number; until then the bars are PROVISIONAL.
 */
export type ProductType =
  | "activity_book_adult"
  | "activity_book_kids"
  | "kids_printable_pack"
  | "etsy_planner"
  | "etsy_wall_art"
  | "etsy_income_log"
  | "etsy_stub"
  | "tpt_resource_pack";

export type ProductFacts = {
  type: ProductType;
  title: string;
  subtitle?: string | null;
  /** Total interior pages (books and packs). */
  pageCount?: number;
  /** Puzzles or mazes, not counting answer pages. */
  puzzleCount?: number;
  /** Worksheet and activity pages, not counting the answer key. */
  contentPages?: number;
  hasAnswerKey?: boolean;
  /** False when the pages have no answers to key (planners, flashcards). Omitted means answers apply. */
  answersApply?: boolean;
  hasCover?: boolean;
  /** Paper sizes the buyer receives, e.g. ["US Letter", "A4"]. */
  paperSizes?: string[];
  /** Number of designs in a set (wall art). */
  designCount?: number;
  /** Print sizes offered (wall art), e.g. ["8x10 in", "11x14 in"]. */
  printSizes?: string[];
  /** Preview images delivered with the pack (TPT shows these on the listing). */
  previewImageCount?: number;
  /** File extensions delivered, lower case without the dot. */
  fileTypes?: string[];
  /** The file-level quality gate result (PDF valid, no label-only pages, puzzles verified). */
  qualityGate?: "PASS" | "FAIL" | "NOT_RUN";
  priceBand?: string | null;
  /** Anything the pipeline wants the reviewer to know (verification summaries). */
  notes?: string[];
};

export type BarGap = { id: string; hard: boolean; detail: string };

export type Bar = {
  type: ProductType;
  label: string;
  /** What the buyer expects, in plain words (goes to the reviewer). */
  expectations: string[];
  hard: (f: ProductFacts) => BarGap[];
};

export type Comparable = {
  niche: ProductType;
  name: string;
  where: string;
  price: string;
  specs: string;
  /** What we could actually read. Never "top seller": that could not be confirmed. */
  evidence: "search-result summary" | "seller-advice article";
  asOf: string;
};

const AS_OF = "2026-10-15";

export const COMPARABLES: Comparable[] = [
  { niche: "activity_book_adult", name: "The Big Book of Sudoku: 1000+ Large Print Puzzles for Adults, Seniors and Teens", where: "Amazon (price tracker snapshot)", price: "$9.99", specs: "1000+ puzzles, easy to extreme", evidence: "search-result summary", asOf: AS_OF },
  { niche: "activity_book_adult", name: "The Big 2026 Sudoku Puzzle Book for Adults and Seniors: 612 Large Print Puzzles with Solutions", where: "Amazon (price tracker snapshot)", price: "$9.99", specs: "612 large print puzzles with solutions", evidence: "search-result summary", asOf: AS_OF },
  { niche: "activity_book_adult", name: "Easy Sudoku for Seniors: 200 Large Print Sudoku Puzzles with Solutions", where: "Walmart listing", price: "$7.99", specs: "200 large print puzzles with solutions", evidence: "search-result summary", asOf: AS_OF },
  { niche: "activity_book_kids", name: "+60 Mazes For Kids Ages 4-8", where: "Walmart listing", price: "$6.99", specs: "60+ mazes, 88 pages", evidence: "search-result summary", asOf: AS_OF },
  { niche: "activity_book_kids", name: "Maze for Kids Ages 4-8 (numbered series)", where: "Harvard Book Store listing", price: "not shown", specs: "100 mazes per volume, one maze per full A4 page", evidence: "search-result summary", asOf: AS_OF },
  { niche: "activity_book_kids", name: "Mazes For Kids Ages 4-8: Maze Activity Book (Activity Nest)", where: "Walmart listing", price: "$7.62", specs: "three difficulty levels (easy, medium, hard)", evidence: "search-result summary", asOf: AS_OF },
  { niche: "kids_printable_pack", name: "Turtle Number Steps (preschool PDF)", where: "Etsy listing 4511560339", price: "not shown", specs: "10 pages: letters, numbers, shapes, matching, counting, tracing; US Letter and A4 files", evidence: "search-result summary", asOf: AS_OF },
  { niche: "kids_printable_pack", name: "Apple Number Steps", where: "Etsy listing 4522340669", price: "NZ$3.34", specs: "9 pages: number forms, tracing, counting, matching, review page; US Letter and A4", evidence: "search-result summary", asOf: AS_OF },
  { niche: "kids_printable_pack", name: "Toddler Number Worksheets", where: "Etsy listing 1811363178", price: "$1.92", specs: "counting 1 to 10, tracing, coloring; Star Seller badge", evidence: "search-result summary", asOf: AS_OF },
  { niche: "kids_printable_pack", name: "Number of the Week", where: "Etsy listing 4409597747", price: "not shown", specs: "243 pages, 19 activities (tracing, counting, mazes, sorting); US Letter and A4", evidence: "search-result summary", asOf: AS_OF },
  { niche: "etsy_planner", name: "Undated weekly planner (two-page lined layout)", where: "Etsy listing 912912456", price: "$2.49", specs: "undated; A4, A5, Letter and Half-Letter; Star Seller", evidence: "search-result summary", asOf: AS_OF },
  { niche: "etsy_planner", name: "Weekly Reset planner", where: "Etsy Pattern shop listing 4558728360", price: "$1.99", specs: "4 PDF files, landscape 7-day layout, lined and unlined, US Letter and A4", evidence: "search-result summary", asOf: AS_OF },
  { niche: "etsy_planner", name: "Growfully Studio undated planner", where: "Etsy shop FAQ", price: "not shown", specs: "A4, A5 and US Letter; fillable PDFs; reusable every year", evidence: "search-result summary", asOf: AS_OF },
  { niche: "etsy_wall_art", name: "Bauhaus Print Trio: Abstract Geometric Wall Art", where: "Etsy", price: "$11.94", specs: "set of 3 digital download", evidence: "search-result summary", asOf: AS_OF },
  { niche: "etsy_wall_art", name: "Black and green Bauhaus set of 3", where: "Etsy", price: "$5.43 sale ($10.85 list)", specs: "set of 3", evidence: "search-result summary", asOf: AS_OF },
  { niche: "etsy_wall_art", name: "Modern Minimalist Geometric Shapes Prints Set, Pack of 3", where: "Etsy", price: "CA$11.86", specs: "pack of 3 abstract posters", evidence: "search-result summary", asOf: AS_OF },
  { niche: "etsy_wall_art", name: "Mid century modern abstract set (BlueYellowGallery)", where: "Etsy", price: "$6.77 sale ($9.03 list)", specs: "each print up to 24x36 in", evidence: "search-result summary", asOf: AS_OF },
  { niche: "etsy_income_log", name: "The Creator's Tax Book: A Printable Tracker for Freelancers and Consultants", where: "Gumroad", price: "$4.99", specs: "35-page PDF with worksheets and instructions", evidence: "search-result summary", asOf: AS_OF },
  { niche: "etsy_income_log", name: "Printable Budget Tracker for Freelancers and Side Hustlers", where: "Gumroad", price: "EUR 3.99", specs: "5-page A4 PDF: income, expenses, savings, monthly summary", evidence: "search-result summary", asOf: AS_OF },
  { niche: "etsy_income_log", name: "Etsy Seller Planner Printable", where: "Payhip", price: "$7.99", specs: "12-page kit with income and expense section, Etsy fee calculation, net profit summary", evidence: "search-result summary", asOf: AS_OF },
  { niche: "tpt_resource_pack", name: "How to Create a Complete & Secure Product Preview for TpT", where: "myprimaryparadise.com (seller blog)", price: "not shown", specs: "every product needs a preview so buyers can see sample pages before paying; show part of the product, not all of it", evidence: "seller-advice article", asOf: "2026-10-16" },
  { niche: "tpt_resource_pack", name: "How to upload worksheets to Teachers Pay Teachers", where: "storyboardthat.com (vendor help page)", price: "not shown", specs: "PDF is the format to upload because it keeps the layout and works on most devices", evidence: "seller-advice article", asOf: "2026-10-16" },
  { niche: "tpt_resource_pack", name: "Mistakes sellers make on TPT", where: "rhodadesignstudio.com (seller blog)", price: "not shown", specs: "buyers click away from listings that do not show what is included; use a preview of real pages (screenshots, a table of contents, teacher notes), especially for products priced $3 and over", evidence: "seller-advice article", asOf: "2026-10-16" },
  { niche: "tpt_resource_pack", name: "Kids printable pack comparables (reused: no TPT page could be read)", where: "see kids_printable_pack above (Etsy preschool packs)", price: "not shown", specs: "9 to 243 pages; US Letter and A4 files; the page-count and size bars below are borrowed from these and are PROVISIONAL", evidence: "search-result summary", asOf: AS_OF },
];

const gap = (id: string, hard: boolean, detail: string): BarGap => ({ id, hard, detail });
const has = (list: string[] | undefined, want: string) => (list ?? []).some((s) => s.toLowerCase().replace(/\s+/g, "") === want.toLowerCase().replace(/\s+/g, ""));
const SELLABLE_FILES = ["pdf", "png", "jpg", "jpeg", "xlsx", "zip"];

function common(f: ProductFacts): BarGap[] {
  const out: BarGap[] = [];
  if (f.qualityGate !== "PASS") out.push(gap("file_quality_gate", true, `the file-level quality gate is ${f.qualityGate ?? "NOT_RUN"}`));
  return out;
}

export const BARS: Record<ProductType, Bar> = {
  activity_book_adult: {
    type: "activity_book_adult",
    label: "Adult puzzle book (KDP)",
    expectations: [
      "Comparable large-print sudoku books list 200 to 1,000+ puzzles with solutions at about $8 to $10.",
      "Puzzles are correct (one solution), large print, with an answer key and a real cover.",
    ],
    hard: (f) => [
      ...common(f),
      ...((f.puzzleCount ?? 0) < 100 ? [gap("puzzle_count", true, `${f.puzzleCount ?? 0} puzzles; comparable books list 200 to 1,000+ (bar: at least 100)`)] : []),
      ...(f.hasAnswerKey ? [] : [gap("answer_key", true, "no answer key")]),
      ...(f.hasCover ? [] : [gap("cover", true, "no cover")]),
      ...((f.pageCount ?? 0) < 24 ? [gap("kdp_min_pages", true, "under the KDP 24-page minimum")] : []),
    ],
  },
  activity_book_kids: {
    type: "activity_book_kids",
    label: "Kids activity book (KDP)",
    expectations: [
      "Comparable kids maze books list 60 to 100 mazes (88 to 100+ pages) at about $7, often with easy, medium and hard levels.",
      "One puzzle per page, big and clear, with an answer key and a real cover.",
    ],
    hard: (f) => [
      ...common(f),
      ...((f.puzzleCount ?? 0) < 60 ? [gap("puzzle_count", true, `${f.puzzleCount ?? 0} puzzles; comparable kids books list 60 to 100 (bar: at least 60)`)] : []),
      ...(f.hasAnswerKey ? [] : [gap("answer_key", true, "no answer key")]),
      ...(f.hasCover ? [] : [gap("cover", true, "no cover")]),
      ...((f.pageCount ?? 0) < 24 ? [gap("kdp_min_pages", true, "under the KDP 24-page minimum")] : []),
    ],
  },
  kids_printable_pack: {
    type: "kids_printable_pack",
    label: "Kids printable pack (Etsy / TPT)",
    expectations: [
      "Comparable preschool packs run 9 to 10 pages at about $2 to $6; a few bundles run to 243 pages.",
      "Buyers expect both US Letter and A4 files, and an answer key when the pages have answers.",
    ],
    hard: (f) => [
      ...common(f),
      ...((f.contentPages ?? 0) < 12 ? [gap("content_pages", true, `${f.contentPages ?? 0} content pages (bar: at least 12)`)] : []),
      ...(has(f.paperSizes, "US Letter") && has(f.paperSizes, "A4") ? [] : [gap("paper_sizes", true, `sizes offered: ${(f.paperSizes ?? []).join(", ") || "none"}; comparable packs include both US Letter and A4`)]),
      ...(f.hasCover ? [] : [gap("cover", true, "no cover or preview image")]),
    ],
  },
  etsy_planner: {
    type: "etsy_planner",
    label: "Etsy undated weekly planner",
    expectations: [
      "Comparable planners are undated, include A4 and US Letter (often A5 too), and offer lined and unlined or fillable versions at about $2 to $5.",
    ],
    hard: (f) => [
      ...common(f),
      ...(has(f.fileTypes, "pdf") ? [] : [gap("pdf_file", true, "no PDF file")]),
      ...(has(f.paperSizes, "US Letter") && has(f.paperSizes, "A4") ? [] : [gap("paper_sizes", true, "needs both A4 and US Letter")]),
      // 52 weekly spreads + 12 monthly overviews are what makes it a year planner; a thin file is not one.
      ...((f.contentPages ?? 0) < 60 ? [gap("content_pages", true, `${f.contentPages ?? 0} real content pages (bar: at least 60: 52 weekly spreads and 12 monthly overviews)`)] : []),
    ],
  },
  etsy_wall_art: {
    type: "etsy_wall_art",
    label: "Etsy printable wall art set",
    expectations: ["Comparable geometric sets are 3 prints at about $5 to $12, with multiple print sizes (up to 24x36 in)."],
    hard: (f) => [
      ...common(f),
      ...((f.designCount ?? 0) < 3 ? [gap("design_count", true, `${f.designCount ?? 0} designs (bar: a set of 3)`)] : []),
      ...((f.printSizes ?? []).length < 3 ? [gap("print_sizes", true, `${(f.printSizes ?? []).length} print sizes (bar: at least 3)`)] : []),
      ...(["png", "jpg", "jpeg", "pdf"].some((t) => has(f.fileTypes, t)) ? [] : [gap("image_files", true, "no print-ready image or PDF files")]),
    ],
  },
  etsy_income_log: {
    type: "etsy_income_log",
    label: "Etsy freelancer income and expense log",
    expectations: ["Comparable trackers run 5 to 35 pages at about $4 to $8, with a monthly summary and expense categories."],
    hard: (f) => [
      ...common(f),
      ...((f.contentPages ?? 0) < 15 ? [gap("content_pages", true, `${f.contentPages ?? 0} real content pages (bar: at least 15: a monthly log for every month plus the summary)`)] : []),
      ...(has(f.fileTypes, "pdf") || has(f.fileTypes, "xlsx") ? [] : [gap("sellable_file", true, "no PDF or spreadsheet file")]),
      ...(f.type === "etsy_income_log" && f.fileTypes?.includes("pdf") && !(has(f.paperSizes, "US Letter") && has(f.paperSizes, "A4")) ? [gap("paper_sizes", true, "a printable log needs both A4 and US Letter")] : []),
    ],
  },
  tpt_resource_pack: {
    type: "tpt_resource_pack",
    label: "Teachers Pay Teachers resource pack (PROVISIONAL bar, confirm with Michael)",
    expectations: [
      "No TPT best-seller page, price or page count could be read on 2026-10-16 (TPT blocks automated reads and search gave only seller blogs). Nothing here is a confirmed top-seller figure.",
      "Seller guidance (see comparables): upload a PDF; every product has a preview of real pages (at least 3 images; for products over $3 buyers expect it); the listing shows what is included.",
      "The pages and paper-size bars are borrowed from comparable preschool printable packs (9 to 243 pages, US Letter and A4) and are provisional until Michael confirms them.",
      "Teachers expect correct content (answers match the questions), an answer key as its own file when pages have answers, and pages that are usable in a classroom as printed.",
    ],
    hard: (f) => [
      ...common(f),
      ...(has(f.fileTypes, "pdf") ? [] : [gap("pdf_file", true, "no PDF file (TPT resources are uploaded as PDF)")]),
      ...((f.contentPages ?? 0) < 12 ? [gap("content_pages", true, `${f.contentPages ?? 0} real content pages (provisional bar: at least 12)`)] : []),
      ...(has(f.paperSizes, "US Letter") ? [] : [gap("us_letter", true, "no US Letter file; TPT teachers are mostly in the US")]),
      ...((f.previewImageCount ?? 0) >= 3 ? [] : [gap("preview_images", true, `${f.previewImageCount ?? 0} preview images (bar: at least 3 real pages shown on the listing)`)]),
      ...(f.hasAnswerKey || f.answersApply === false ? [] : [gap("answer_key", true, "no answer key file")]),
      ...(f.hasCover ? [] : [gap("cover", true, "no cover or thumbnail")]),
    ],
  },
  etsy_stub: {
    type: "etsy_stub",
    label: "Etsy draft (unknown type)",
    expectations: ["A listing is only a product if the file a buyer downloads exists and is a sellable format."],
    hard: (f) => [
      ...common(f),
      ...((f.fileTypes ?? []).some((t) => SELLABLE_FILES.includes(t)) ? [] : [gap("sellable_file", true, `files delivered: ${(f.fileTypes ?? []).join(", ") || "none"}; placeholder text, CSV or Markdown files are not a product`)]),
    ],
  },
};

export function evaluateBar(f: ProductFacts): BarGap[] {
  return BARS[f.type].hard(f);
}

export function comparablesFor(type: ProductType): Comparable[] {
  return COMPARABLES.filter((c) => c.niche === type);
}
