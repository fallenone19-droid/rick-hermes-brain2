/** What the Core Health tool switches off (break tests) and what it counts as an error. Kept in a module so a test can check it against the real files. */
export type Mutation = { guard: string; file: string; find: string; replace: string; run: string[] };
export const MUTATIONS: Mutation[] = [
  { guard: "approvals: only an APPROVED gate may be landed", file: "src/lib/rick-loop-doctor/decide.ts", find: 'if (String(gate.status) !== "APPROVED") return false;', replace: "if (false) return false;", run: ["npx", "tsx", "scripts/rick-loop-doctor-smoke.mts"] },
  { guard: "merger: never push main, never force-push a merged PR", file: "src/lib/rick-loop-doctor/decide.ts", find: 'if (name === "main" || name === "master") return "REFUSE_PUSH_MAIN";', replace: "", run: ["npx", "tsx", "scripts/rick-loop-doctor-smoke.mts"] },
  { guard: "spending cap: no launch once the cap is reached", file: "src/lib/rick-loop-doctor/decide.ts", find: "    : opts.spendCapReached\n    ?", replace: "    : false\n    ?", run: ["npx", "tsx", "--test", "src/lib/rick-loop-doctor/spend-cap.test.ts"] },
  { guard: "notification rule: only four kinds may push", file: "control-center/lib/phone-push.js", find: '  if (kind === "test" || id === "alert:test") return "test";\n  return "silent";', replace: '  if (kind === "test" || id === "alert:test") return "test";\n  return "morning";', run: ["npx", "tsx", "--test", "control-center/test/phone-push.test.js"] },
  { guard: "secret scan: a key in a diff is caught", file: "src/lib/rick-security/secret-scan.ts", find: "sk-[A-Za-z0-9_-]{20,}`) }", replace: "sk-[A-Za-z0-9_-]{2000,}`) }", run: ["npx", "tsx", "--test", "src/lib/rick-security/secret-scan.test.ts", "src/lib/rick-security/pr-diff-secret-scan.test.ts"] },
  { guard: "kill switch: ON means stopped", file: "control-center/lib/kill-switch.js", find: "return parsed.enabled === true;", replace: "return false;", run: ["npx", "tsx", "--test", "control-center/test/kill-switch.test.js"] },
];

export const ERR_PATTERN = /Skipped a step|STEP_TIMEOUT|Command failed|could not be (brought|checked|written|synced)|Doctor failed|DOCTOR_TREE_|launch failed|Phone not sent|refused to force-push|SUPERVISOR_BLOCKED|REFUSE_|crash|Error:|not parse|timed out|Could not (close|land|rebase|merge)/i;
