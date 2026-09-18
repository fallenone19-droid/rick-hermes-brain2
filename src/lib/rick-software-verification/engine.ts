/**
 * Software Verification Stage 2 — orchestrator.
 */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import {
  getProject,
  saveProject,
  type SoftwareProject,
} from "@/lib/rick-software-factory";
import {
  executeLocal,
  registerArtifact,
  ensureExecutionDirs,
  recordExecutionFeedback,
} from "@/lib/rick-execution";
import { redactSecretsInText } from "@/lib/rick-cyber/redact";
import {
  healthCheck,
  startLocalApp,
  stopLocalApp,
  type AppHandle,
} from "./app-lifecycle";
import {
  detectChrome,
  launchLocalBrowser,
  type LocalBrowserSession,
} from "./browser";
import { emitVerificationEvent } from "./events";
import {
  getVerifiedHash,
  latestRunForProject,
  markProcessed,
  newVerificationId,
  saveRun,
  saveWorkflows,
  setVerifiedHash,
  wasProcessed,
} from "./persistence";
import { workflowsForProject } from "./workflows";
import {
  DEFAULT_VERIFICATION_LIMITS,
  type SoftwareVerificationRun,
  type StepResult,
  type VerificationStep,
  type VerificationWorkflow,
  type WorkflowResult,
} from "./types";
import {
  prepareApiFixture,
  prepareCliFixture,
  prepareWebCrudFixture,
} from "./fixtures";

function verificationArtifactsDir(): string {
  return path.join(
    process.cwd(),
    ".hermes",
    "sandbox-work",
    "execution",
    "artifacts",
  );
}

async function hashTree(root: string): Promise<string> {
  const h = createHash("sha256");
  async function walk(dir: string) {
    let entries: string[] = [];
    try {
      entries = await fs.readdir(dir);
    } catch {
      return;
    }
    for (const e of entries.sort()) {
      if (e === "node_modules" || e === "data.json" || e.startsWith(".")) continue;
      const p = path.join(dir, e);
      const st = await fs.stat(p);
      if (st.isDirectory()) await walk(p);
      else {
        h.update(p);
        h.update(await fs.readFile(p));
      }
    }
  }
  await walk(root);
  return h.digest("hex");
}

async function runHttpStep(
  baseUrl: string,
  step: VerificationStep,
): Promise<StepResult> {
  const t0 = Date.now();
  const method = step.method ?? "GET";
  const url = `${baseUrl}${step.path ?? "/"}`;
  if (!url.includes("127.0.0.1") && !url.includes("localhost")) {
    return {
      stepId: step.id,
      passed: false,
      detail: "EXTERNAL_NAVIGATION_BLOCKED",
      durationMs: 0,
    };
  }
  return new Promise((resolve) => {
    const req = http.request(
      url,
      { method, headers: { "Content-Type": "application/json" } },
      (res) => {
        let body = "";
        res.on("data", (c) => (body += c));
        res.on("end", () => {
          const expected = step.expected ?? "200";
          const status = String(res.statusCode ?? 0);
          const passed = status === expected || body.includes(expected);
          resolve({
            stepId: step.id,
            passed,
            detail: `HTTP ${status} ${redactSecretsInText(body).slice(0, 120)}`,
            durationMs: Date.now() - t0,
          });
        });
      },
    );
    req.on("error", (e) =>
      resolve({
        stepId: step.id,
        passed: false,
        detail: redactSecretsInText(String(e.message)),
        durationMs: Date.now() - t0,
      }),
    );
    if (step.body) req.write(step.body);
    req.end();
  });
}

async function runBrowserStep(
  browser: LocalBrowserSession,
  baseUrl: string,
  step: VerificationStep,
  _app: AppHandle | null,
): Promise<StepResult> {
  void _app;
  const t0 = Date.now();
  try {
    switch (step.type) {
      case "NAVIGATE": {
        const url = step.url?.startsWith("http")
          ? step.url
          : `${baseUrl}${step.url ?? "/"}`;
        await browser.navigate(url);
        break;
      }
      case "CLICK":
        await browser.click(step.selector!);
        break;
      case "TYPE":
        await browser.type(step.selector!, step.value ?? "");
        break;
      case "SUBMIT":
        await browser.click(step.selector ?? "#save");
        break;
      case "WAIT_FOR":
        await browser.waitForSelector(step.selector!, step.timeoutMs ?? 5000);
        break;
      case "ASSERT_TEXT":
        await browser.assertText(step.selector!, step.expected ?? "");
        break;
      case "ASSERT_ELEMENT":
        await browser.assertElement(step.selector!);
        break;
      case "ASSERT_URL": {
        const href = await browser.currentUrl();
        if (!href.includes(step.expected ?? "")) {
          throw new Error(`URL assert failed: ${href}`);
        }
        break;
      }
      case "RELOAD":
        await browser.reload();
        break;
      case "SET_VIEWPORT":
        await browser.setViewport(step.width ?? 1280, step.height ?? 800);
        break;
      case "EVAL": {
        const v = await browser.evaluate(step.script ?? "true");
        if (String(v) !== String(step.expected ?? "true")) {
          throw new Error(`EVAL expected ${step.expected} got ${v}`);
        }
        break;
      }
      case "RESTART_APP":
        // handled by engine
        break;
      default:
        throw new Error(`Unsupported browser step ${step.type}`);
    }
    return {
      stepId: step.id,
      passed: true,
      detail: step.description,
      durationMs: Date.now() - t0,
    };
  } catch (e) {
    return {
      stepId: step.id,
      passed: false,
      detail: redactSecretsInText(e instanceof Error ? e.message : String(e)),
      durationMs: Date.now() - t0,
    };
  }
}

async function executeWorkflow(opts: {
  workflow: VerificationWorkflow;
  baseUrl: string;
  browser: LocalBrowserSession | null;
  app: AppHandle | null;
  cwd: string;
}): Promise<WorkflowResult> {
  const steps: StepResult[] = [];
  for (const step of opts.workflow.steps) {
    let result: StepResult;
    if (step.type === "HTTP_REQUEST") {
      result = await runHttpStep(opts.baseUrl, step);
    } else if (step.type === "CLI_RUN") {
      const r = await executeLocal({
        actionType: "RUN_COMMAND",
        description: step.description,
        command: step.command ?? "node",
        args: step.args,
        workingDirectory: opts.cwd,
        recordFeedback: false,
      });
      result = {
        stepId: step.id,
        passed: r.status === "SUCCESS",
        detail: r.stdoutSummary ?? r.status,
        durationMs: r.durationMs,
      };
    } else if (!opts.browser) {
      result = {
        stepId: step.id,
        passed: false,
        detail: "BROWSER_VERIFICATION_BLOCKED",
        durationMs: 0,
      };
    } else {
      result = await runBrowserStep(
        opts.browser,
        opts.baseUrl,
        step,
        opts.app,
      );
    }
    steps.push(result);
    if (!result.passed) {
      return {
        workflowId: opts.workflow.id,
        name: opts.workflow.name,
        critical: opts.workflow.critical,
        passed: false,
        steps,
        severity: opts.workflow.critical ? "CRITICAL" : "MEDIUM",
        error: result.detail,
      };
    }
  }
  return {
    workflowId: opts.workflow.id,
    name: opts.workflow.name,
    critical: opts.workflow.critical,
    passed: true,
    steps,
  };
}

function syntheticProject(opts: {
  id: string;
  rootPath: string;
  projectType: SoftwareProject["projectType"];
  name: string;
}): SoftwareProject {
  const now = new Date().toISOString();
  return {
    id: opts.id,
    name: opts.name,
    description: opts.name,
    idea: opts.name,
    projectType: opts.projectType,
    status: "READY_LOCAL",
    maturity: "MVP_LOCAL",
    readyGate: "UI_VERIFICATION_REQUIRED",
    rootPath: opts.rootPath,
    requirements: [
      {
        id: "req_create",
        kind: "FUNCTIONAL",
        text: "User can add a subscription",
        priority: "must",
        acceptanceCriteria: ["item appears", "total updates"],
      },
      {
        id: "req_delete",
        kind: "FUNCTIONAL",
        text: "User can delete",
        priority: "must",
        acceptanceCriteria: ["item gone"],
      },
      {
        id: "req_persist",
        kind: "FUNCTIONAL",
        text: "Persists locally",
        priority: "must",
        acceptanceCriteria: ["reload keeps data"],
      },
      {
        id: "req_validate",
        kind: "SECURITY",
        text: "Validation",
        priority: "must",
        acceptanceCriteria: ["invalid rejected"],
      },
      {
        id: "req_run",
        kind: "OPERABILITY",
        text: "App runs",
        priority: "must",
        acceptanceCriteria: ["starts locally"],
      },
    ],
    assumptions: [],
    milestoneIds: [],
    taskIds: [],
    artifactIds: [],
    acceptanceMatrix: [],
    technicalFeasibility: "FEASIBLE",
    marketValidated: false,
    technicallyValidated: true,
    progress: {
      method: "verified_milestones",
      completedMilestones: 0,
      totalMilestones: 0,
      ratio: 0,
    },
    warnings: [],
    blockers: [],
    createdAt: now,
    updatedAt: now,
  };
}

export type VerifyOpts = {
  projectId?: string;
  project?: SoftwareProject;
  fixture?:
    | "web"
    | "web-broken-save"
    | "web-api500"
    | "web-console"
    | "web-mobile-broken"
    | "api"
    | "cli";
  brokenSaveRepair?: boolean;
  maxRepairCycles?: number;
  idempotencyKey?: string;
  skipBrowser?: boolean;
  buildMustFail?: boolean;
};

export async function runSoftwareVerification(
  opts: VerifyOpts = {},
): Promise<{ run: SoftwareVerificationRun; text: string }> {
  await ensureExecutionDirs();
  const key = opts.idempotencyKey;
  if (key && (await wasProcessed(key))) {
    const existing = opts.projectId
      ? await latestRunForProject(opts.projectId)
      : null;
    if (existing) {
      return {
        run: existing,
        text: `Idempotent skip — ${existing.finalResult}`,
      };
    }
  }

  let project = opts.project;
  if (!project && opts.projectId) {
    project = (await getProject(opts.projectId)) ?? undefined;
  }

  // Fixture mode for smoke/acceptance
  let port = 43127 + Math.floor(Math.random() * 100);
  const startCmd = "node";
  let startArgs: string[] = [];
  let cwd = "";
  let healthPath = "/";

  if (opts.fixture?.startsWith("web") || (!project && !opts.fixture)) {
    const fx = await prepareWebCrudFixture({
      brokenSave: opts.fixture === "web-broken-save",
      api500: opts.fixture === "web-api500",
      consoleError: opts.fixture === "web-console",
      mobileBroken: opts.fixture === "web-mobile-broken",
    });
    cwd = fx.dir;
    startArgs = ["server.js"];
    healthPath = "/health";
    project =
      project ??
      syntheticProject({
        id: newVerificationId("svp"),
        rootPath: fx.dir,
        projectType: "WEB_APP",
        name: "Subscription Tracker Fixture",
      });
  } else if (opts.fixture === "api") {
    const fx = await prepareApiFixture();
    cwd = fx.dir;
    startArgs = ["server.js"];
    healthPath = "/health";
    port = 43128 + Math.floor(Math.random() * 50);
    project = syntheticProject({
      id: newVerificationId("svp"),
      rootPath: fx.dir,
      projectType: "API",
      name: "API Fixture",
    });
  } else if (opts.fixture === "cli") {
    const fx = await prepareCliFixture();
    cwd = fx.dir;
    project = syntheticProject({
      id: newVerificationId("svp"),
      rootPath: fx.dir,
      projectType: "CLI",
      name: "CLI Fixture",
    });
  } else if (project) {
    cwd = project.rootPath;
    // Prefer documented run if node server present
    try {
      await fs.access(path.join(cwd, "server.js"));
      startArgs = ["server.js"];
      healthPath = "/health";
    } catch {
      /* CLI/library path */
    }
  }

  if (!project) throw new Error("No project for verification");

  const codeHash = await hashTree(project.rootPath);
  const priorHash = await getVerifiedHash(project.id);
  if (priorHash && priorHash !== codeHash) {
    const stale = await latestRunForProject(project.id);
    if (stale && !stale.stale) {
      stale.stale = true;
      stale.finalResult = "STALE_VERIFICATION";
      await saveRun(stale);
      await emitVerificationEvent({
        kind: "STALE_VERIFICATION",
        message: `Prior verification stale for ${project.id}`,
        projectId: project.id,
        significance: "notable",
      });
    }
  }

  const run: SoftwareVerificationRun = {
    id: newVerificationId("vrun"),
    projectId: project.id,
    projectType: project.projectType,
    status: "PLANNED",
    workflowIds: [],
    workflowResults: [],
    browserMode: "UNAVAILABLE",
    consoleErrors: [],
    networkErrors: [],
    issues: [],
    screenshotRefs: [],
    artifactIds: [],
    codeHash,
    repairCycles: 0,
    finalResult: "SOFTWARE_NOT_VERIFIED",
    acceptanceTrace: [],
    warnings: [],
    blockers: [],
    apiIntegrationStatus: "LOCAL_VERIFIED",
    technicallyVerified: false,
    marketValidated: false,
    stale: false,
    idempotencyKey: key,
    startedAt: new Date().toISOString(),
  };

  await emitVerificationEvent({
    kind: "VERIFICATION_RUN_STARTED",
    message: `Verification started for ${project.name}`,
    projectId: project.id,
    runId: run.id,
    significance: "important",
  });

  // Build/test gate — browser pass cannot override
  if (opts.buildMustFail) {
    run.status = "FAILED";
    run.finalResult = "SOFTWARE_NOT_VERIFIED";
    run.blockers.push("Build/test suite failed — UI cannot override");
    run.completedAt = new Date().toISOString();
    await saveRun(run);
    return { run, text: formatVerificationReport(run, project) };
  }

  const workflows = workflowsForProject(project);
  await saveWorkflows(workflows);
  run.workflowIds = workflows.map((w) => w.id);

  let app: AppHandle | null = null;
  let browser: LocalBrowserSession | null = null;

  try {
    // CLI path — no browser
    if (project.projectType === "CLI" || project.projectType === "LIBRARY") {
      run.browserMode = "CLI_ONLY";
      run.status = "VERIFYING";
      for (const wf of workflows) {
        await emitVerificationEvent({
          kind: "WORKFLOW_STARTED",
          message: wf.name,
          projectId: project.id,
          runId: run.id,
        });
        const result = await executeWorkflow({
          workflow: wf,
          baseUrl: "http://127.0.0.1",
          browser: null,
          app: null,
          cwd: project.rootPath,
        });
        run.workflowResults.push(result);
        await emitVerificationEvent({
          kind: result.passed ? "WORKFLOW_PASSED" : "WORKFLOW_STEP_FAILED",
          message: `${wf.name}: ${result.passed ? "PASS" : result.error}`,
          projectId: project.id,
          runId: run.id,
          significance: "notable",
        });
      }
    } else {
      // Start local app
      run.status = "STARTING_APP";
      app = await startLocalApp({
        command: startCmd,
        args: startArgs,
        cwd,
        port,
        healthPath,
      });
      run.pid = app.pid;
      run.port = app.port;
      run.baseUrl = app.baseUrl;
      await emitVerificationEvent({
        kind: "LOCAL_APP_STARTED",
        message: `App on ${app.baseUrl} pid=${app.pid}`,
        projectId: project.id,
        runId: run.id,
        significance: "notable",
      });

      const health = await healthCheck(app.baseUrl, healthPath);
      if (!health.ok) {
        throw new Error(`Health check failed: ${health.detail}`);
      }
      await emitVerificationEvent({
        kind: "HEALTH_CHECK_PASSED",
        message: health.detail,
        projectId: project.id,
        runId: run.id,
      });

      const needsBrowser = project.projectType !== "API";
      if (needsBrowser && !opts.skipBrowser) {
        const chrome = detectChrome();
        if (!chrome.ok) {
          run.status = "BLOCKED";
          run.finalResult = "BROWSER_VERIFICATION_BLOCKED";
          run.blockers.push(chrome.detail);
          run.completedAt = new Date().toISOString();
          await saveRun(run);
          return { run, text: formatVerificationReport(run, project) };
        }
        browser = await launchLocalBrowser();
        run.browserMode = "CDP_CHROME_LOCAL";
      } else {
        run.browserMode = "HTTP_ONLY";
      }

      run.status = "VERIFYING";
      const maxRepair = opts.maxRepairCycles ?? DEFAULT_VERIFICATION_LIMITS.maxRepairCycles;

      for (let attempt = 0; attempt <= maxRepair; attempt++) {
        run.workflowResults = [];
        let failedCritical: WorkflowResult | null = null;

        for (const wf of workflows) {
          // API projects: only HTTP workflows
          if (project.projectType === "API" && wf.steps.every((s) => s.type !== "HTTP_REQUEST")) {
            continue;
          }
          await emitVerificationEvent({
            kind: "WORKFLOW_STARTED",
            message: wf.name,
            projectId: project.id,
            runId: run.id,
          });
          const result = await executeWorkflow({
            workflow: wf,
            baseUrl: app.baseUrl,
            browser,
            app,
            cwd: project.rootPath,
          });
          run.workflowResults.push(result);
          if (!result.passed) {
            await emitVerificationEvent({
              kind: "WORKFLOW_STEP_FAILED",
              message: `${wf.name}: ${result.error}`,
              projectId: project.id,
              runId: run.id,
              significance: "important",
            });
            // Screenshot on failure
            if (browser && run.screenshotRefs.length < DEFAULT_VERIFICATION_LIMITS.maxScreenshots) {
              try {
                const shot = path.join(
                  verificationArtifactsDir(),
                  `verify_${run.id}_${wf.id}.png`,
                );
                await browser.screenshot(shot);
                const art = await registerArtifact({
                  taskId: run.id,
                  projectId: project.id,
                  absOrRelPath: shot,
                  type: "verification_screenshot",
                });
                run.screenshotRefs.push(shot);
                run.artifactIds.push(art.artifactId);
              } catch {
                /* ignore screenshot failures */
              }
            }
            if (wf.critical) {
              failedCritical = result;
              break;
            } else {
              run.warnings.push(`Noncritical workflow failed: ${wf.name}`);
            }
          } else {
            await emitVerificationEvent({
              kind: "WORKFLOW_PASSED",
              message: wf.name,
              projectId: project.id,
              runId: run.id,
            });
          }
        }

        if (browser) {
          run.consoleErrors = browser.consoleErrors.slice(
            0,
            DEFAULT_VERIFICATION_LIMITS.maxConsoleErrorsStored,
          );
          run.networkErrors = browser.networkErrors.slice(0, 40);
          for (const c of run.consoleErrors) {
            await emitVerificationEvent({
              kind: "CONSOLE_ERROR_FOUND",
              message: c,
              projectId: project.id,
              runId: run.id,
              significance: "notable",
            });
            run.issues.push({
              severity: /uncaught|TypeError|ReferenceError/i.test(c)
                ? "HIGH"
                : "MEDIUM",
              kind: "CONSOLE",
              message: c,
              redacted: true,
            });
          }
          for (const n of run.networkErrors) {
            const isServerError = /\b5\d\d\b/.test(n);
            const isApi = /\/api\//.test(n);
            run.issues.push({
              severity: isServerError || isApi ? "HIGH" : "MEDIUM",
              kind: "NETWORK",
              message: n,
              redacted: true,
            });
          }
        }

        if (!failedCritical) break;

        // Repair loop for known broken-save fixture — patch in place via Execution Engine
        if (
          opts.fixture === "web-broken-save" &&
          attempt < maxRepair &&
          opts.brokenSaveRepair !== false
        ) {
          run.status = "REPAIRING";
          run.repairCycles += 1;
          await emitVerificationEvent({
            kind: "REPAIR_REQUESTED",
            message: `Repair cycle ${run.repairCycles}: enable Save handler`,
            projectId: project.id,
            runId: run.id,
            significance: "important",
          });
          await stopLocalApp(app);
          if (browser) {
            await browser.close();
            browser = null;
          }

          const serverPath = path.join(cwd, "server.js");
          const patched = await prepareWebCrudFixture({ brokenSave: false });
          const fixedSrc = await fs.readFile(patched.serverFile, "utf8");
          await executeLocal({
            actionType: "WRITE_FILE",
            description: "Repair Save button fixture bug",
            workingDirectory: cwd,
            targetPaths: [serverPath],
            content: fixedSrc,
            recordFeedback: true,
          });
          await fs.writeFile(path.join(cwd, "data.json"), "[]", "utf8");
          opts.fixture = "web";

          await emitVerificationEvent({
            kind: "REPAIR_COMPLETED",
            message: "Patched Save button bug",
            projectId: project.id,
            runId: run.id,
            significance: "important",
          });

          app = await startLocalApp({
            command: startCmd,
            args: ["server.js"],
            cwd,
            port: port + run.repairCycles,
            healthPath,
          });
          run.baseUrl = app.baseUrl;
          run.port = app.port;
          run.pid = app.pid;
          browser = await launchLocalBrowser();
          run.status = "VERIFYING";
          await emitVerificationEvent({
            kind: "REGRESSION_STARTED",
            message: "Re-run workflows after repair",
            projectId: project.id,
            runId: run.id,
            significance: "notable",
          });
          continue;
        }

        if (attempt >= maxRepair) {
          run.blockers.push(
            `Repair limit reached (${maxRepair}): ${failedCritical.error}`,
          );
          break;
        }

        // Unfixable / no repair strategy
        run.blockers.push(failedCritical.error ?? "critical workflow failed");
        break;
      }
    }

    // Acceptance traceability
    for (const req of project.requirements) {
      const related = run.workflowResults.filter((w) =>
        workflows.find((x) => x.id === w.workflowId)?.requirementIds.includes(req.id),
      );
      const passed =
        related.length === 0
          ? "SKIP"
          : related.every((r) => r.passed)
            ? "PASS"
            : "FAIL";
      run.acceptanceTrace.push({
        requirementId: req.id,
        requirement: req.text,
        criterion: req.acceptanceCriteria.join("; "),
        workflowId: related[0]?.workflowId,
        result: passed,
        evidence: related.map((r) => `${r.name}:${r.passed}`).join(", ") || "n/a",
      });
    }

    const criticalFailed = run.workflowResults.some(
      (w) => w.critical && !w.passed,
    );
    const criticalIssue = run.issues.some((i) => i.severity === "CRITICAL");
    const highIssue = run.issues.some((i) => i.severity === "HIGH");

    if (criticalFailed || run.blockers.length || criticalIssue) {
      run.status = "FAILED";
      run.finalResult = "SOFTWARE_NOT_VERIFIED";
      await emitVerificationEvent({
        kind: "VERIFICATION_FAILED",
        message: run.blockers.join("; ") || "critical workflow/issue failed",
        projectId: project.id,
        runId: run.id,
        significance: "important",
      });
      await recordExecutionFeedback({
        workflow: "software_verification",
        expected: "critical workflows pass",
        result: {
          id: run.id,
          requestId: run.id,
          taskId: run.id,
          startedAt: run.startedAt!,
          completedAt: new Date().toISOString(),
          status: "FAILED",
          changedFiles: [],
          createdArtifacts: [],
          verification: { passed: false, checks: [] },
          retryCount: run.repairCycles,
          mode: "APPLY_LOCAL",
          durationMs: 0,
          errorCategory: "VERIFICATION_FAILURE",
        },
      }).catch(() => undefined);
    } else if (highIssue || run.warnings.length) {
      if (highIssue) {
        run.warnings.push("Unresolved HIGH runtime defect(s)");
      }
      run.finalResult = "SOFTWARE_VERIFIED_WITH_WARNINGS";
      run.status = "PASSED";
      run.technicallyVerified = true;
    } else {
      run.status = "PASSED";
      run.finalResult = "SOFTWARE_VERIFIED_LOCAL";
      run.technicallyVerified = true;
    }

    if (
      run.finalResult === "SOFTWARE_VERIFIED_LOCAL" ||
      run.finalResult === "SOFTWARE_VERIFIED_WITH_WARNINGS"
    ) {
      const newHash = await hashTree(project.rootPath);
      run.codeHash = newHash;
      await setVerifiedHash(project.id, newHash);
      await emitVerificationEvent({
        kind: "VERIFICATION_PASSED",
        message: run.finalResult,
        projectId: project.id,
        runId: run.id,
        significance: "important",
      });
      await emitVerificationEvent({
        kind: "SOFTWARE_VERIFIED_LOCAL",
        message: `${project.name} ${run.finalResult}`,
        projectId: project.id,
        runId: run.id,
        significance: "important",
      });

      // Update factory project gate if persisted
      const stored = await getProject(project.id);
      if (stored) {
        stored.readyGate =
          run.finalResult === "SOFTWARE_VERIFIED_LOCAL"
            ? "SOFTWARE_VERIFIED_LOCAL"
            : "SOFTWARE_VERIFIED_WITH_WARNINGS";
        stored.technicallyValidated = true;
        stored.marketValidated = false;
        stored.updatedAt = new Date().toISOString();
        await saveProject(stored);
      } else if (project.readyGate === "UI_VERIFICATION_REQUIRED" || project.readyGate === "SOFTWARE_READY_LOCAL") {
        project.readyGate =
          run.finalResult === "SOFTWARE_VERIFIED_LOCAL"
            ? "SOFTWARE_VERIFIED_LOCAL"
            : "SOFTWARE_VERIFIED_WITH_WARNINGS";
      }
    }
  } catch (e) {
    run.status = "FAILED";
    run.finalResult = "SOFTWARE_NOT_VERIFIED";
    run.blockers.push(redactSecretsInText(e instanceof Error ? e.message : String(e)));
    await emitVerificationEvent({
      kind: "VERIFICATION_FAILED",
      message: run.blockers[0]!,
      projectId: project.id,
      runId: run.id,
      significance: "important",
    });
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    if (app) await stopLocalApp(app).catch(() => undefined);
    run.completedAt = new Date().toISOString();
    await saveRun(run);
    if (key) await markProcessed(key);
  }

  return { run, text: formatVerificationReport(run, project) };
}

export function formatVerificationReport(
  run: SoftwareVerificationRun,
  project: SoftwareProject,
): string {
  return [
    `## Software Verification — ${project.name}`,
    `run=${run.id}`,
    `project=${run.projectId}`,
    `type=${run.projectType}`,
    `browserMode=${run.browserMode}`,
    `codeHash=${run.codeHash.slice(0, 12)}…`,
    `status=${run.status}`,
    `final=${run.finalResult}`,
    `repairCycles=${run.repairCycles}`,
    `TECHNICALLY_VERIFIED=${run.technicallyVerified}`,
    `MARKET_VALIDATED=${run.marketValidated}`,
    `apiIntegration=${run.apiIntegrationStatus}`,
    "",
    "### Workflows",
    ...run.workflowResults.map(
      (w) => `- [${w.passed ? "PASS" : "FAIL"}] ${w.name}${w.critical ? " (critical)" : ""} ${w.error ?? ""}`,
    ),
    "",
    "### Acceptance trace",
    ...run.acceptanceTrace.map(
      (a) => `- [${a.result}] ${a.requirement} ← ${a.evidence}`,
    ),
    "",
    run.warnings.length ? `Warnings: ${run.warnings.join("; ")}` : "",
    run.blockers.length ? `Blockers: ${run.blockers.join("; ")}` : "",
    `Screenshots: ${run.screenshotRefs.length}`,
    "",
    "PRODUCTION DEPLOYMENT: DISABLED",
    "REAL MONEY ACTIONS: DISABLED",
    "AUTONOMOUS PUBLISHING: DISABLED",
    "EXTERNAL ACCOUNT AUTOMATION: DISABLED",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Mark verification stale when code changes. */
export async function checkStaleVerification(
  projectId: string,
  rootPath: string,
): Promise<{ stale: boolean; run: SoftwareVerificationRun | null }> {
  const hash = await hashTree(rootPath);
  const verified = await getVerifiedHash(projectId);
  const run = await latestRunForProject(projectId);
  if (verified && verified !== hash && run) {
    run.stale = true;
    run.finalResult = "STALE_VERIFICATION";
    await saveRun(run);
    return { stale: true, run };
  }
  return { stale: false, run };
}

export async function testExternalNavigationBlocked(): Promise<boolean> {
  const browser = await launchLocalBrowser();
  try {
    await browser.navigate("https://example.com");
    await browser.close();
    return false;
  } catch (e) {
    await browser.close();
    return String(e).includes("EXTERNAL_NAVIGATION_BLOCKED");
  }
}
