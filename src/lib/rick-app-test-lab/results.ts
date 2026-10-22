/**
 * Rick App Test Lab: turns one run's raw outputs (Maestro's JUnit reports, the phone's crash and error logs, the stand-in PC's
 * request log) into the results file the Health page will show. Pure functions; the runner (runner.ts) does the I/O.
 * A failing flow is information for Michael: it stops nothing and spends nothing.
 */
export const APP_PACKAGE = "com.michaelhall.rick";
export const RESULTS_SCHEMA = 1;

export type FlowResult = { name: string; passed: boolean; seconds: number; failure: string; screenshots: string[] };
export type PcRequest = { at?: string; method: string; path: string; body?: Record<string, unknown>; authed?: boolean; status?: number; dropped?: boolean; lab?: boolean };
export type RequestCheck = { name: string; ok: boolean; detail: string };
/** shutDown: the Windows half shut the phone down at the end (or it was asked to keep it: kept). "unknown" when the run never reached that point. */
export type PhoneInfo = { serial: string; android: string; accel: string; bootedByLab: boolean; bootSeconds: number; shutDown: "yes" | "no" | "kept" | "unknown" };
export type LabResults = {
  schema: number;
  ranAt: string;
  ok: boolean;
  summary: string;
  apk: { file: string; versionName: string; sha256: string; sizeBytes: number };
  phone: PhoneInfo;
  /** Seconds of the first flow: a cleared install opened, signed in and Home shown (the cold-start figure the Health page shows). */
  coldStartSeconds: number;
  flows: FlowResult[];
  missingFlows: string[];
  crashes: string[];
  errors: string[];
  requestChecks: RequestCheck[];
  runDir: string;
  error: string;
};

const attr = (tag: string, name: string): string => {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return m ? m[1]!.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&") : "";
};

/** Maestro's JUnit report: one <testcase> per flow; a failed flow carries a <failure> element. Several reports may be joined. */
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

/**
 * Lines from the phone's logs that mean the Rick app crashed or froze: a fatal exception whose "Process:" line names the app,
 * an ANR for the app (the system log, not the crash buffer), or the app's process dying. Other apps' crashes never count.
 */
export function crashLines(logcat: string, pkg = APP_PACKAGE): string[] {
  const lines = logcat.split(/\r?\n/);
  const hits: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if ((/ANR in /.test(line) || /Process .* has died/.test(line)) && line.includes(pkg)) { hits.push(line.trim()); continue; }
    if (!/FATAL EXCEPTION/.test(line)) continue;
    for (let j = i + 1; j < Math.min(lines.length, i + 8) && !/FATAL EXCEPTION/.test(lines[j]!); j++) {
      if (!/\bProcess: /.test(lines[j]!)) continue;
      if (lines[j]!.includes(pkg)) hits.push(line.trim());
      break;
    }
  }
  return hits;
}

/** Error-level lines the system writes about the app that are known to be harmless on the virtual phone (each with its reason). */
const BENIGN_ERROR = [
  /E\/FrameTracker\b/, // the jank tracker timing out an animation measurement (the lab turns animations off)
  /E\/libprocessgroup\b/, // "Failed to kill process cgroup" when the lab force-stops the app at the end
];

/** Error-level lines that name the app and are not on the harmless list: the rubric's "no unexpected error". */
export function unexpectedErrors(errorLog: string, pkg = APP_PACKAGE): string[] {
  return errorLog.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.includes(pkg) && !BENIGN_ERROR.some((re) => re.test(l)) && !/FATAL EXCEPTION|ANR in |has died/.test(l));
}

/** The stand-in PC's log, one JSON object per line; unreadable lines are skipped. */
export function parseRequestLog(text: string): PcRequest[] {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).flatMap((l) => {
    try { const v = JSON.parse(l); return v && typeof v === "object" && typeof v.path === "string" ? [v as PcRequest] : []; } catch { return []; }
  });
}

/** What the flows must and must not have sent the PC: the proof that Pause and STOP only opened their sheets, and that the error flows were real. */
export function requestChecks(reqs: PcRequest[]): RequestCheck[] {
  const app = reqs.filter((r) => !r.lab);
  const posts = (p: string) => app.filter((r) => r.method === "POST" && r.path === p);
  const logins = posts("/api/app/v1/login");
  const refused = logins.filter((r) => r.status === 401).length;
  const accepted = logins.filter((r) => r.status === 200).length;
  const readings = posts("/api/app/v1/budget/reading");
  const reading = readings[0];
  const values = (reading?.body as { values?: Record<string, string> } | undefined)?.values ?? {};
  // The sheet sends every pre-filled field too; the one the flow typed must arrive as 42.
  const readingOk = readings.length === 1 && (reading?.body as { service?: string })?.service === "cursor" && String(values.cursor_models_pct) === "42";
  const dropped = app.filter((r) => r.dropped).length;
  return [
    { name: "signed in", ok: accepted >= 1, detail: `${accepted} accepted sign-in(s)` },
    { name: "wrong password refused", ok: refused === 1, detail: `${refused} refused sign-in(s); the wrong-password flow must cause exactly one` },
    { name: "Pause sent nothing", ok: posts("/api/app/v1/pause").length === 0, detail: `${posts("/api/app/v1/pause").length} pause request(s); Cancel must send none` },
    { name: "STOP sent nothing", ok: posts("/api/app/v1/kill-switch").length === 0, detail: `${posts("/api/app/v1/kill-switch").length} stop request(s); the confirm sheet alone must send none` },
    { name: "Budget reading saved once", ok: readingOk, detail: readings.length === 0 ? "no reading reached the PC" : `${readings.length} reading(s): ${JSON.stringify(readings.map((r) => r.body))}`.slice(0, 300) },
    { name: "PC-down phase was real", ok: dropped >= 1, detail: `${dropped} request(s) dropped while the stand-in PC was down` },
  ];
}

export function buildResults(input: {
  ranAt: string;
  runDir: string;
  apk: LabResults["apk"];
  phone: PhoneInfo;
  /** Every flow the run was supposed to execute (the names in the flow files); one missing from the reports fails the run. */
  expectedFlows: string[];
  junitXml: string;
  screenshots: string[];
  crashLog: string;
  errorLog: string;
  requestLog: string;
  error?: string;
}): LabResults {
  const parsed = parseJunit(input.junitXml);
  const flows: FlowResult[] = parsed.map((f) => {
    const stem = f.name.slice(0, 2);
    return { ...f, screenshots: input.screenshots.filter((s) => /^\d\d/.test(s) && s.startsWith(stem)).sort() };
  });
  const crashes = [...crashLines(input.crashLog), ...crashLines(input.errorLog)];
  const errors = unexpectedErrors(input.errorLog);
  const checks = requestChecks(parseRequestLog(input.requestLog));
  const error = input.error ?? "";
  const missingFlows = input.expectedFlows.filter((name) => !flows.some((f) => f.name === name));
  // A phone left running when it should have been shut down is a failed step, said as such (never a silent PASS).
  const phoneOk = input.phone.shutDown !== "no";
  const ok = !error && input.expectedFlows.length > 0 && missingFlows.length === 0 && flows.every((f) => f.passed) && crashes.length === 0 && errors.length === 0 && checks.every((c) => c.ok) && phoneOk;
  const passed = flows.filter((f) => f.passed).length;
  const summary = error
    ? `The run did not finish: ${error}`
    : `${passed} of ${input.expectedFlows.length} flows passed${missingFlows.length ? ` (${missingFlows.length} never reported: ${missingFlows.join(", ")})` : ""}, ${crashes.length} crash(es), ${errors.length} unexpected error line(s), ${checks.filter((c) => !c.ok).length} request check(s) failed${phoneOk ? "" : ", the virtual phone is STILL RUNNING"}`;
  const coldStartSeconds = flows.find((f) => f.name.startsWith("01"))?.seconds ?? 0;
  return { schema: RESULTS_SCHEMA, ranAt: input.ranAt, ok, summary, apk: input.apk, phone: input.phone, coldStartSeconds, flows, missingFlows, crashes, errors, requestChecks: checks, runDir: input.runDir, error };
}

/** The lines the runner prints and the report quotes. */
export function renderLines(r: LabResults): string[] {
  const lines = [
    `APP_TEST_LAB=${r.ok ? "PASS" : "FAIL"} ${r.summary}`,
    `phone ${r.phone.serial || "(none)"} Android ${r.phone.android || "?"} ${r.phone.bootedByLab ? `booted by the lab in ${r.phone.bootSeconds} s` : "already running"}${r.phone.accel ? `; ${r.phone.accel}` : ""}; ${{ yes: "shut down at the end", no: "FAIL: still running at the end", kept: "kept running (asked)", unknown: "shutdown unknown (the run did not get that far)" }[r.phone.shutDown]}`,
    `apk ${r.apk.versionName} ${(r.apk.sizeBytes / 1024 / 1024).toFixed(1)} MB; cleared install to Home in ${r.coldStartSeconds.toFixed(1)} s`,
  ];
  for (const f of r.flows) lines.push(`${f.passed ? "PASS" : "FAIL"} ${f.name} (${f.seconds.toFixed(1)} s)${f.failure ? `: ${f.failure}` : ""}${f.screenshots.length ? ` [${f.screenshots.length} picture(s)]` : ""}`);
  for (const c of r.requestChecks) lines.push(`${c.ok ? "OK  " : "FAIL"} ${c.name}: ${c.detail}`);
  for (const c of r.crashes) lines.push(`CRASH ${c}`);
  for (const e of r.errors) lines.push(`ERROR ${e}`);
  return lines;
}
