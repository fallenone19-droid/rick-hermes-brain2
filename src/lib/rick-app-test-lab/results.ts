/**
 * Rick App Test Lab: turns one run's raw outputs (Maestro's JUnit report, the phone's crash log, the stand-in PC's request log)
 * into the results file the Health page will show. Pure functions; the runner (scripts/rick-app-test-lab.mts) does the I/O.
 * A failing flow is information for Michael: it stops nothing and spends nothing.
 */
export const APP_PACKAGE = "com.michaelhall.rick";
export const RESULTS_SCHEMA = 1;

export type FlowResult = { name: string; passed: boolean; seconds: number; failure: string; screenshots: string[] };
export type PcRequest = { at?: string; method: string; path: string; body?: Record<string, unknown>; authed?: boolean };
export type RequestCheck = { name: string; ok: boolean; detail: string };
export type PhoneInfo = { serial: string; android: string; accel: string; bootedByLab: boolean; bootSeconds: number };
export type LabResults = {
  schema: number;
  ranAt: string;
  ok: boolean;
  summary: string;
  apk: { file: string; versionName: string; sha256: string };
  phone: PhoneInfo;
  flows: FlowResult[];
  crashes: string[];
  requestChecks: RequestCheck[];
  runDir: string;
  error: string;
};

const attr = (tag: string, name: string): string => {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return m ? m[1]!.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&") : "";
};

/** Maestro's JUnit report: one <testcase> per flow; a failed flow carries a <failure> element. */
export function parseJunit(xml: string): Omit<FlowResult, "screenshots">[] {
  const out: Omit<FlowResult, "screenshots">[] = [];
  const re = /<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const head = m[1]!;
    const inner = m[3] ?? "";
    const fail = /<failure\b([^>]*)(?:\/>|>([\s\S]*?)<\/failure>)/.exec(inner);
    const failure = fail ? (attr(fail[0]!, "message") || (fail[2] ?? "").trim() || "failed").replace(/\s+/g, " ").slice(0, 400) : "";
    out.push({ name: attr(` ${head}`, "name") || "(unnamed)", passed: !fail, seconds: Number(attr(` ${head}`, "time")) || 0, failure });
  }
  return out;
}

/** Lines from the phone's crash log that belong to the Rick app (a fatal exception, a freeze, or the process dying). */
export function crashLines(logcat: string, pkg = APP_PACKAGE): string[] {
  const lines = logcat.split(/\r?\n/);
  const hits: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if ((/ANR in /.test(line) || /Process .* has died/.test(line)) && line.includes(pkg)) { hits.push(line.trim()); continue; }
    if (!/FATAL EXCEPTION/.test(line)) continue;
    // The "Process: <package>" line follows within a few lines; stop at the next crash so another app's crash is never counted.
    for (let j = i + 1; j < Math.min(lines.length, i + 8) && !/FATAL EXCEPTION/.test(lines[j]!); j++) {
      if (!/\bProcess: /.test(lines[j]!)) continue;
      if (lines[j]!.includes(pkg)) hits.push(line.trim());
      break;
    }
  }
  return hits;
}

/** The stand-in PC's log, one JSON object per line; unreadable lines are skipped. */
export function parseRequestLog(text: string): PcRequest[] {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).flatMap((l) => {
    try { const v = JSON.parse(l); return v && typeof v === "object" && typeof v.path === "string" ? [v as PcRequest] : []; } catch { return []; }
  });
}

/** What the flows must and must not have sent the PC: the proof that Pause and STOP only opened their sheets. */
export function requestChecks(reqs: PcRequest[]): RequestCheck[] {
  const posts = (p: string) => reqs.filter((r) => r.method === "POST" && r.path === p);
  const logins = posts("/api/app/v1/login");
  const readings = posts("/api/app/v1/budget/reading");
  const reading = readings[0];
  const values = (reading?.body as { values?: Record<string, string> } | undefined)?.values ?? {};
  // The sheet sends every pre-filled field too; the one the flow typed must arrive as 42.
  const readingOk = readings.length === 1 && (reading?.body as { service?: string })?.service === "cursor" && String(values.cursor_models_pct) === "42";
  return [
    { name: "signed in", ok: logins.length >= 1, detail: `${logins.length} sign-in request(s)` },
    { name: "Pause sent nothing", ok: posts("/api/app/v1/pause").length === 0, detail: `${posts("/api/app/v1/pause").length} pause request(s); Cancel must send none` },
    { name: "STOP sent nothing", ok: posts("/api/app/v1/kill-switch").length === 0, detail: `${posts("/api/app/v1/kill-switch").length} stop request(s); the confirm sheet alone must send none` },
    { name: "Budget reading saved once", ok: readingOk, detail: readings.length === 0 ? "no reading reached the PC" : `${readings.length} reading(s): ${JSON.stringify(readings.map((r) => r.body))}`.slice(0, 300) },
  ];
}

export function buildResults(input: {
  ranAt: string;
  runDir: string;
  apk: LabResults["apk"];
  phone: PhoneInfo;
  junitXml: string;
  screenshots: string[];
  crashLog: string;
  requestLog: string;
  error?: string;
}): LabResults {
  const parsed = parseJunit(input.junitXml);
  const flows: FlowResult[] = parsed.map((f) => {
    const stem = f.name.slice(0, 2);
    return { ...f, screenshots: input.screenshots.filter((s) => /^\d\d/.test(s) && s.startsWith(stem)).sort() };
  });
  const crashes = crashLines(input.crashLog);
  const checks = requestChecks(parseRequestLog(input.requestLog));
  const error = input.error ?? "";
  const ok = !error && flows.length > 0 && flows.every((f) => f.passed) && crashes.length === 0 && checks.every((c) => c.ok);
  const passed = flows.filter((f) => f.passed).length;
  const summary = error
    ? `The run did not finish: ${error}`
    : `${passed} of ${flows.length} flows passed, ${crashes.length} crash(es), ${checks.filter((c) => !c.ok).length} request check(s) failed`;
  return { schema: RESULTS_SCHEMA, ranAt: input.ranAt, ok, summary, apk: input.apk, phone: input.phone, flows, crashes, requestChecks: checks, runDir: input.runDir, error };
}

/** The lines the runner prints and the report quotes. */
export function renderLines(r: LabResults): string[] {
  const lines = [`APP_TEST_LAB=${r.ok ? "PASS" : "FAIL"} ${r.summary}`, `phone ${r.phone.serial || "(none)"} Android ${r.phone.android || "?"} ${r.phone.bootedByLab ? `booted by the lab in ${r.phone.bootSeconds} s` : "already running"}${r.phone.accel ? `; ${r.phone.accel}` : ""}`];
  for (const f of r.flows) lines.push(`${f.passed ? "PASS" : "FAIL"} ${f.name} (${f.seconds.toFixed(1)} s)${f.failure ? `: ${f.failure}` : ""}${f.screenshots.length ? ` [${f.screenshots.length} picture(s)]` : ""}`);
  for (const c of r.requestChecks) lines.push(`${c.ok ? "OK  " : "FAIL"} ${c.name}: ${c.detail}`);
  for (const c of r.crashes) lines.push(`CRASH ${c}`);
  return lines;
}
