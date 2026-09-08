/**
 * RickDataAdapter — read-only access to Rick memory / read models.
 * Rick remains canonical. Cache is projection-only.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { getDb, settingGet, settingSet } from "./db.js";
import { redactSecretsInText } from "./security.js";

function rickRoot() {
  const fromEnv = process.env.RICK_ROOT || settingGet("rick_root");
  if (fromEnv) return path.resolve(fromEnv);
  // sibling: control-deck/../ = Rick workspace
  return path.resolve(path.join(path.dirname(path.dirname(new URL(import.meta.url).pathname)), ".."));
}

function memoryRoot() {
  const override = process.env.RICK_MEMORY_PATH || settingGet("rick_memory_path");
  if (override) return path.resolve(override);
  return path.join(rickRoot(), ".hermes", "memory");
}

function safeReadJson(file, fallback = null) {
  try {
    if (!existsSync(file)) return fallback;
    const raw = readFileSync(file, "utf8");
    return JSON.parse(redactSecretsInText(raw));
  } catch {
    return fallback;
  }
}

function listJsonFiles(dir, limit = 50) {
  if (!existsSync(dir)) return [];
  try {
    return readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => {
        const p = path.join(dir, f);
        const st = statSync(p);
        return { file: f, path: p, mtime: st.mtimeMs };
      })
      .sort((a, b) => b.mtime - a.mtime)
      .slice(0, limit);
  } catch {
    return [];
  }
}

export function isRickIntegrationEnabled() {
  const flag =
    settingGet("rick_integration_enabled") ||
    process.env.RICK_INTEGRATION_ENABLED ||
    "true";
  return String(flag).toLowerCase() !== "false" && flag !== "0";
}

export function getRickOnlineStatus() {
  if (!isRickIntegrationEnabled()) {
    return { online: false, status: "DISABLED", detail: "RICK_INTEGRATION_ENABLED=false" };
  }
  const root = rickRoot();
  const mem = memoryRoot();
  const packageJson = path.join(root, "package.json");
  if (!existsSync(packageJson)) {
    return { online: false, status: "NOT_CONNECTED", detail: `Rick root missing: ${root}` };
  }
  // Presence of memory dir or package = reachable filesystem read model
  const hasMemory = existsSync(mem);
  return {
    online: hasMemory,
    status: hasMemory ? "CONNECTED" : "DEGRADED",
    detail: hasMemory ? "Rick memory readable" : "Rick package found but memory missing",
    root,
    memory: mem,
  };
}

function cacheGet(key) {
  const row = getDb().prepare("SELECT payload, fetched_at FROM rick_cache WHERE key = ?").get(key);
  if (!row) return null;
  try {
    return { data: JSON.parse(row.payload), fetchedAt: row.fetched_at };
  } catch {
    return null;
  }
}

function cacheSet(key, data) {
  const payload = redactSecretsInText(JSON.stringify(data));
  getDb()
    .prepare(
      `INSERT INTO rick_cache (key, payload, fetched_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at`,
    )
    .run(key, payload, new Date().toISOString());
}

export function readWorkers() {
  const status = getRickOnlineStatus();
  if (!status.online) return { status: status.status, workers: [], detail: status.detail };
  const store = safeReadJson(path.join(memoryRoot(), "workers", "store.json"), { workers: [] });
  const workers = Array.isArray(store.workers)
    ? store.workers
    : Array.isArray(store)
      ? store
      : Object.values(store.byId || store.agents || {});
  const mapped = workers.map((w) => ({
    id: w.id || w.workerId || "unknown",
    name: w.name || w.label || w.id,
    type: w.type || w.role || w.kind || "unknown",
    status: w.status || w.state || "UNKNOWN",
    currentTask: w.currentTaskId || w.currentTask || w.taskId || null,
    lastActivity: w.lastActivityAt || w.updatedAt || w.lastSeenAt || null,
    recentResult: w.lastResult || w.recentResult || null,
    verification: w.verification || w.lastVerification || null,
    reliability: w.reliability ?? w.score ?? null,
    location: w.location || w.provider || w.runtime || null,
  }));
  cacheSet("workers", mapped);
  return { status: "CONNECTED", workers: mapped, detail: null };
}

export function readTasks() {
  const status = getRickOnlineStatus();
  if (!status.online) return { status: status.status, tasks: [], detail: status.detail };
  const mem = memoryRoot();
  const candidates = [
    path.join(mem, "rick-work-tasks.json"),
    path.join(mem, "tasks", "store.json"),
    path.join(mem, "execution", "tasks.json"),
  ];
  let tasks = [];
  for (const c of candidates) {
    const data = safeReadJson(c, null);
    if (!data) continue;
    if (Array.isArray(data)) tasks = data;
    else if (Array.isArray(data.tasks)) tasks = data.tasks;
    else if (data.byId) tasks = Object.values(data.byId);
    if (tasks.length) break;
  }
  const mapped = tasks.slice(0, 200).map((t) => ({
    id: t.id || t.taskId,
    title: t.title || t.name || t.summary || t.id,
    project: t.projectId || t.project || t.projectName || null,
    owner: t.owner || t.assignee || t.workerId || null,
    priority: t.priority || null,
    status: t.status || t.state || "UNKNOWN",
    phase: t.phase || t.currentPhase || null,
    lastActivity: t.updatedAt || t.lastActivityAt || null,
    blockedReason: t.blockedReason || t.blockReason || null,
    verification: t.verification || t.verificationStatus || null,
  }));
  cacheSet("tasks", mapped);
  return { status: "CONNECTED", tasks: mapped, detail: mapped.length ? null : "NO DATA" };
}

export function readProjects() {
  const status = getRickOnlineStatus();
  if (!status.online) return { status: status.status, projects: [], detail: status.detail };
  const mem = memoryRoot();
  const projects = [];
  const factory = safeReadJson(path.join(mem, "software-factory", "projects.json"), null);
  if (factory) {
    const list = Array.isArray(factory) ? factory : factory.projects || Object.values(factory.byId || {});
    for (const p of list) {
      projects.push({
        id: p.id,
        name: p.name || p.title || p.id,
        kind: "software",
        status: p.status || "UNKNOWN",
        updatedAt: p.updatedAt || null,
      });
    }
  }
  const books = listJsonFiles(path.join(mem, "books"), 20);
  for (const f of books) {
    const p = safeReadJson(f.path, {});
    projects.push({
      id: p.id || f.file,
      name: p.title || p.name || f.file,
      kind: "book",
      status: p.status || "UNKNOWN",
      updatedAt: new Date(f.mtime).toISOString(),
    });
  }
  const opps = safeReadJson(path.join(mem, "opportunities", "store.json"), null);
  if (opps) {
    const list = Array.isArray(opps) ? opps : opps.opportunities || [];
    for (const o of list.slice(0, 30)) {
      projects.push({
        id: o.id,
        name: o.title || o.name || o.id,
        kind: o.category || "opportunity",
        status: o.status || "UNKNOWN",
        updatedAt: o.updatedAt || null,
      });
    }
  }
  cacheSet("projects", projects);
  return {
    status: "CONNECTED",
    projects,
    detail: projects.length ? null : "NO DATA",
  };
}

export function readResearch() {
  const status = getRickOnlineStatus();
  if (!status.online) return { status: status.status, runs: [], detail: status.detail };
  const dir = path.join(memoryRoot(), "research", "runs");
  const files = listJsonFiles(dir, 40);
  const runs = files.map((f) => {
    const r = safeReadJson(f.path, {});
    return {
      id: r.id || f.file,
      question: r.question || r.query || r.title || "—",
      mode: r.mode || r.researchMode || null,
      sourceCount: r.sourceCount ?? r.sources?.length ?? null,
      freshness: r.freshness || r.updatedAt || new Date(f.mtime).toISOString(),
      conflicts: r.conflicts || r.conflictCount || null,
      claims: r.claims?.length ?? r.claimCount ?? null,
      evidence: r.evidence?.length ?? r.evidenceCount ?? null,
      stage13: r.stage13 || r.stage13Result || null,
      status: r.status || "UNKNOWN",
    };
  });
  cacheSet("research", runs);
  return { status: "CONNECTED", runs, detail: runs.length ? null : "NO DATA" };
}

export function readTrends() {
  const status = getRickOnlineStatus();
  if (!status.online) return { status: status.status, trends: [], detail: status.detail };
  const dir = path.join(memoryRoot(), "trends");
  let trends = [];
  const store = safeReadJson(path.join(dir, "store.json"), null);
  if (store) {
    trends = Array.isArray(store) ? store : store.trends || Object.values(store.byId || {});
  } else {
    for (const f of listJsonFiles(dir, 30)) {
      const t = safeReadJson(f.path, {});
      if (t.topic || t.name) trends.push(t);
    }
  }
  const mapped = trends.slice(0, 50).map((t) => ({
    topic: t.topic || t.name || t.id,
    direction: t.direction || t.trend || null,
    momentum: t.momentum ?? null,
    confidence: t.confidence ?? null,
    timeWindow: t.timeWindow || t.window || null,
    sourceQuality: t.sourceQuality || t.quality || null,
    limitations: t.limitations || t.caveats || null,
    lastUpdate: t.updatedAt || t.lastUpdate || null,
  }));
  cacheSet("trends", mapped);
  return { status: "CONNECTED", trends: mapped, detail: mapped.length ? null : "NO DATA" };
}

export function readOpportunities() {
  const status = getRickOnlineStatus();
  if (!status.online) return { status: status.status, opportunities: [], detail: status.detail };
  const store = safeReadJson(path.join(memoryRoot(), "opportunities", "store.json"), null);
  const scoutDir = path.join(memoryRoot(), "scout-runs");
  let list = [];
  if (store) {
    list = Array.isArray(store) ? store : store.opportunities || Object.values(store.byId || {});
  }
  if (!list.length) {
    for (const f of listJsonFiles(scoutDir, 10)) {
      const run = safeReadJson(f.path, {});
      const opps = run.opportunities || run.results || [];
      list.push(...opps);
    }
  }
  const mapped = list.slice(0, 50).map((o) => ({
    id: o.id,
    title: o.title || o.name || o.id,
    category: o.category || o.type || null,
    confidence: o.confidence ?? null,
    trend: o.trend || null,
    status: o.status || "UNKNOWN",
    validation: o.validation || o.validationStatus || null,
    automationFit: o.automationFit || o.fit || null,
    nextAction: o.nextAction || o.action || null,
    killRevisit: o.killRevisit || o.disposition || null,
  }));
  cacheSet("opportunities", mapped);
  return { status: "CONNECTED", opportunities: mapped, detail: mapped.length ? null : "NO DATA" };
}

export function readBooks() {
  const status = getRickOnlineStatus();
  if (!status.online) {
    return {
      status: status.status,
      concepts: [],
      opportunities: [],
      interviews: [],
      blueprints: [],
      selected: null,
      insufficientEvidence: [],
      detail: status.detail,
    };
  }
  const store = safeReadJson(path.join(memoryRoot(), "books", "store.json"), {
    runs: [],
    concepts: [],
    decisions: [],
    selected: null,
  });
  const stage2 = safeReadJson(path.join(memoryRoot(), "books", "stage2-store.json"), {
    interviews: [],
    blueprints: [],
    decisions: [],
  });
  const stage3 = safeReadJson(path.join(memoryRoot(), "books", "stage3-store.json"), {
    bibles: [],
    issues: [],
    retcons: [],
  });
  const stage4 = safeReadJson(path.join(memoryRoot(), "books", "stage4-store.json"), {
    draftRuns: [],
    sceneDrafts: [],
    chapterDrafts: [],
  });
  const stage5 = safeReadJson(path.join(memoryRoot(), "books", "stage5-store.json"), {
    editorialRuns: [],
    editProposals: [],
  });
  const stage6 = safeReadJson(path.join(memoryRoot(), "books", "stage6-store.json"), {
    packages: [],
    runs: [],
  });
  const latest = (store.runs || [])[0] || null;
  const concepts = (store.concepts || []).slice(0, 50).map((c) => ({
    id: c.id,
    title: c.workingTitle || c.title || c.id,
    bookType: c.bookType || null,
    genre: c.genre || null,
    hook: c.oneSentenceHook || "",
    overall: c.score?.overall || null,
    confidence: c.confidence || null,
    status: c.status || "DRAFT_CONCEPT",
    createdAt: c.createdAt || null,
    unknowns: Array.isArray(c.unknowns) ? c.unknowns.slice(0, 5) : [],
  }));
  const opportunities = (latest?.opportunities || []).slice(0, 30).map((o) => ({
    id: o.id,
    title: o.title,
    genre: o.genre,
    status: o.status,
    confidence: o.confidence,
  }));
  const interviews = (stage2.interviews || []).slice(0, 30).map((i) => ({
    id: i.id,
    conceptId: i.bookConceptId,
    status: i.status,
    remaining: (i.remainingUnknowns || []).length,
    decisions: (i.decisions || []).map((d) => d.decision).slice(0, 8),
    updatedAt: i.updatedAt,
  }));
  const blueprints = (stage2.blueprints || []).slice(0, 30).map((b) => ({
    id: b.id,
    version: b.version,
    title: b.workingTitle,
    status: b.status,
    structure: b.structure?.kind,
    chapters: Array.isArray(b.chapters) ? b.chapters.length : 0,
    verification: b.verification?.status,
    alignment: b.commercialAlignment,
  }));
  const bibles = (stage3.bibles || []).slice(0, 30).map((b) => ({
    id: b.id,
    version: b.version,
    title: b.workingTitle,
    status: b.status,
    continuityScore: b.continuityScore,
    characters: Array.isArray(b.characters) ? b.characters.length : 0,
    threads: Array.isArray(b.threads) ? b.threads.length : 0,
    openIssues: Array.isArray(b.issues)
      ? b.issues.filter((i) => i.issueStatus === "OPEN").length
      : 0,
    openQuestions: Array.isArray(b.openQuestions)
      ? b.openQuestions.filter((q) => q.questionStatus !== "RESOLVED").length
      : 0,
    verification: b.verification?.verificationStatus,
  }));
  const continuityIssues = (stage3.bibles || []).flatMap((b) =>
    (b.issues || [])
      .filter((i) => i.issueStatus === "OPEN")
      .slice(0, 15)
      .map((i) => ({
        bibleId: b.id,
        severity: i.severity,
        code: i.code,
        title: i.title,
        status: i.issueStatus,
      })),
  );
  const threads = (stage3.bibles || []).flatMap((b) =>
    (b.threads || []).slice(0, 20).map((t) => ({
      bibleId: b.id,
      threadId: t.threadId,
      status: t.threadStatus,
      type: t.threadType,
      description: t.description,
    })),
  );
  const timeline = (stage3.bibles || []).flatMap((b) =>
    (b.timeline || []).slice(0, 30).map((e) => ({
      bibleId: b.id,
      event: e.event,
      when: typeof e.when === "object" ? JSON.stringify(e.when) : e.when,
      location: e.location || "",
      chapter: e.chapter || "",
    })),
  );
  const setupsPayoffs = (stage3.bibles || []).flatMap((b) =>
    (b.setupsPayoffs || []).slice(0, 20).map((s) => ({
      bibleId: b.id,
      status: s.linkStatus,
      setup: s.setup,
      payoff: s.intendedPayoff,
    })),
  );
  const draftRuns = (stage4.draftRuns || []).slice(0, 30).map((d) => ({
    id: d.id,
    bibleId: d.bibleId,
    kind: d.kind,
    lifecycle: d.lifecycle,
    chapterNumber: d.chapterNumber,
    updatedAt: d.updatedAt,
  }));
  const sceneDrafts = (stage4.sceneDrafts || []).slice(0, 40).map((d) => ({
    id: d.id,
    bibleId: d.bibleId,
    sceneId: d.sceneId,
    chapterNumber: d.chapterNumber,
    lifecycle: d.lifecycle,
    repairCount: d.repairCount,
  }));
  const chapterDrafts = (stage4.chapterDrafts || []).slice(0, 30).map((d) => ({
    id: d.id,
    bibleId: d.bibleId,
    chapterNumber: d.chapterNumber,
    lifecycle: d.lifecycle,
    sceneCount: Array.isArray(d.sceneDraftIds) ? d.sceneDraftIds.length : 0,
  }));
  const editorialRuns = (stage5.editorialRuns || []).slice(0, 30).map((r) => ({
    id: r.id,
    bibleId: r.bibleId,
    status: r.status,
    manuscriptVersion: r.manuscriptVersion,
    bibleVersion: r.bibleVersion,
    acceptedCount: r.acceptedCount || 0,
    rejectedCount: r.rejectedCount || 0,
    proposalCount: Array.isArray(r.proposalIds) ? r.proposalIds.length : 0,
    updatedAt: r.updatedAt,
  }));
  const editProposals = (stage5.editProposals || []).slice(0, 60).map((p) => ({
    id: p.id,
    runId: p.runId,
    bibleId: p.bibleId,
    type: p.type,
    lifecycle: p.lifecycle,
    reason: p.reason,
    chapterNumber: p.chapterNumber ?? null,
    sceneId: p.sceneId || null,
    editorWorkerId: p.editorWorkerId,
    verifierWorkerId: p.verifierWorkerId || null,
    canonImpact: p.canonImpact,
    decision: p.decision?.decision || null,
    updatedAt: p.updatedAt,
  }));
  const openEditorialIssues = (stage5.editProposals || []).flatMap((p) =>
    (p.issues || [])
      .filter((i) => i.status === "OPEN")
      .map((i) => ({
        proposalId: p.id,
        bibleId: p.bibleId,
        severity: i.severity,
        code: i.code,
        blocking: i.blocking,
        detail: i.detail,
      })),
  );
  const acceptedEdits = editProposals.filter((p) => p.lifecycle === "ACCEPTED");
  const rejectedEdits = editProposals.filter((p) => p.lifecycle === "REJECTED");
  const manuscriptVersionSummary = editorialRuns.reduce((acc, r) => {
    if (!acc[r.bibleId] || r.manuscriptVersion > acc[r.bibleId]) {
      acc[r.bibleId] = r.manuscriptVersion;
    }
    return acc;
  }, {});
  const publishingPackages = (stage6.packages || []).slice(0, 40).map((p) => ({
    id: p.id,
    bookId: p.bookId,
    title: p.title,
    readiness: p.readiness,
    manuscriptVersion: p.manuscriptVersion,
    status: p.status,
    unresolvedCount: Array.isArray(p.unresolvedIssues) ? p.unresolvedIssues.length : 0,
    formats: Array.isArray(p.formatTargets) ? p.formatTargets.join(",") : "",
    pricingRecommendationOnly: p.pricingRecommendation?.recommendationOnly === true,
    liveUpload: p.safety?.liveUpload || "DISABLED",
    updatedAt: p.updatedAt,
  }));
  const publishingRuns = (stage6.runs || []).slice(0, 30).map((r) => ({
    id: r.id,
    bookId: r.bookId,
    packageId: r.packageId,
    status: r.status,
    startedAt: r.startedAt,
    completedAt: r.completedAt,
  }));
  cacheSet("books", {
    concepts,
    opportunities,
    interviews,
    blueprints,
    bibles,
    continuityIssues,
    threads,
    sceneDrafts,
    chapterDrafts,
    draftRuns,
    editorialRuns,
    editProposals,
    openEditorialIssues,
    acceptedEdits,
    rejectedEdits,
    manuscriptVersionSummary,
    publishingPackages,
    publishingRuns,
    selected: store.selected,
  });
  return {
    status: "CONNECTED",
    concepts,
    opportunities,
    interviews,
    blueprints,
    bibles,
    continuityIssues,
    threads,
    timeline,
    setupsPayoffs,
    sceneDrafts,
    chapterDrafts,
    draftRuns,
    editorialRuns,
    editProposals,
    openEditorialIssues,
    acceptedEdits,
    rejectedEdits,
    manuscriptVersionSummary,
    publishingPackages,
    publishingRuns,
    selected: store.selected || null,
    insufficientEvidence: latest?.insufficientEvidence || [],
    needsMichael: [
      ...concepts.filter((c) =>
        ["NEEDS_INPUT", "READY_FOR_REVIEW", "DRAFT_CONCEPT"].includes(c.status),
      ),
      ...bibles.filter((b) =>
        ["NEEDS_INPUT", "READY_FOR_REVIEW"].includes(b.status),
      ),
    ],
    readyForAuthorInterview: concepts.filter(
      (c) => c.status === "READY_FOR_AUTHOR_INTERVIEW",
    ),
    readyForBookBible: blueprints.filter((b) => b.status === "READY_FOR_BOOK_BIBLE"),
    readyForDraftingFactory: bibles.filter(
      (b) => b.status === "READY_FOR_DRAFTING_FACTORY",
    ),
    detail:
      concepts.length ||
      opportunities.length ||
      interviews.length ||
      blueprints.length ||
      bibles.length
        ? null
        : "NO DATA",
    note: "Read-only. Stage 4 drafts visible. No Publish / KDP / full-book one-shot / spend.",
  };
}

export function readDevelopment() {
  const status = getRickOnlineStatus();
  const root = rickRoot();
  const devRoot = path.join(root, ".hermes", "development");
  if (!status.online) {
    return {
      status: status.status,
      stages: [],
      deferred: [],
      scores: [],
      detail: status.detail,
      automation: "DISABLED",
      lastAutomationRun: null,
      lastReview: null,
      reviewDecision: null,
      humanReviewRequired: null,
      discordDelivery: "UNKNOWN",
      nextApprovedStage: null,
    };
  }
  const roadmap = safeReadJson(path.join(devRoot, "RICK_BUILD_ROADMAP.json"), {
    stages: [],
    currentStageId: null,
  });
  const checkpoint = safeReadJson(path.join(devRoot, "CURRENT_CHECKPOINT.json"), null);
  const scorecard = safeReadJson(path.join(devRoot, "SCORECARD.json"), { scores: [] });
  const runs = safeReadJson(path.join(devRoot, "stage-runs.json"), []) || [];
  const reviewsIndex =
    safeReadJson(path.join(devRoot, "reviews", "index.json"), []) || [];
  const latestReviewMeta = Array.isArray(reviewsIndex) ? reviewsIndex[0] : null;
  let latestReview = null;
  if (latestReviewMeta?.inputHash && latestReviewMeta?.policyVersion) {
    const safePolicy = String(latestReviewMeta.policyVersion).replace(
      /[^a-zA-Z0-9._-]/g,
      "_",
    );
    const file = `${String(latestReviewMeta.inputHash).slice(0, 24)}_${safePolicy}.json`;
    latestReview = safeReadJson(path.join(devRoot, "reviews", file), null);
  }
  const notifs = safeReadJson(
    path.join(memoryRoot(), "rick-dev-orchestrator-notifications.json"),
    { notifications: [] },
  );
  const lastNotif = (notifs.notifications || [])[0] || null;
  const lastDelivery =
    lastNotif?.deliveryAttempts?.[lastNotif.deliveryAttempts.length - 1] || null;
  const stages = (roadmap.stages || []).map((s) => ({
    id: s.id,
    name: s.name,
    lane: s.lane,
    status: s.status,
    sequence: s.sequence,
    reviewAfter: s.reviewAfter,
    deferredReason: s.deferredReason || null,
  }));
  const last = Array.isArray(runs) ? runs[0] : null;
  const approved = stages.filter((s) => s.status === "APPROVED");
  const automationEnabled =
    process.env.RICK_DEV_AUTOMATION === "1" ||
    process.env.RICK_DEV_AUTOMATION === "ENABLED";
  const decision =
    latestReview?.decision?.decision ||
    latestReviewMeta?.decision ||
    null;
  const humanRequired =
    latestReview?.decision?.humanActionRequired ??
    latestReviewMeta?.humanActionRequired ??
    null;
  const openaiSecretPresent = Boolean(
    process.env.OPENAI_API_KEY && String(process.env.OPENAI_API_KEY).trim(),
  );
  const openaiReviewer = openaiSecretPresent
    ? "CONNECTED"
    : "NOT_CONFIGURED";
  const validationResult =
    latestReview?.validationResult ||
    (decision === "APPROVE" ? "PASS" : decision ? "BLOCKED" : null);
  const resumeState = safeReadJson(path.join(devRoot, "resume-state.json"), null);
  let automationState = automationEnabled ? "IDLE" : "DISABLED";
  if (automationEnabled && resumeState) automationState = "PAUSED";
  return {
    status: "CONNECTED",
    currentStageId: roadmap.currentStageId,
    stages,
    deferred: stages.filter((s) => s.status === "DEFERRED"),
    approved,
    scores: (scorecard.scores || []).map((s) => ({
      capability: s.capability,
      score: s.score,
      stage: s.lastVerifiedStage,
    })),
    checkpoint,
    lastRun: last
      ? {
          runId: last.runId,
          stageId: last.stageId,
          status: last.status,
          stopReason: last.stopReason,
          completedAt: last.completedAt || null,
        }
      : null,
    needsReview: (Array.isArray(runs) ? runs : [])
      .filter((r) => r.status === "REVIEW_REQUIRED")
      .slice(0, 10)
      .map((r) => ({
        stageId: r.stageId,
        runId: r.runId,
        stopReason: r.stopReason,
      })),
    blocked: (Array.isArray(runs) ? runs : [])
      .filter((r) => r.status === "BLOCKED")
      .slice(0, 10)
      .map((r) => ({
        stageId: r.stageId,
        runId: r.runId,
        stopReason: r.stopReason,
      })),
    safety: {
      platformWrites: "DISABLED",
      autonomousSpending: "DISABLED",
      autonomousPublishing: "DISABLED",
      productionDeployment: "DISABLED",
    },
    automation: automationState,
    openaiReviewer,
    openaiModel: process.env.OPENAI_REVIEW_MODEL || "(default)",
    lastAutomationRun: last
      ? `${last.stageId} · ${last.runId} · ${last.status}${
          last.completedAt ? ` @ ${last.completedAt}` : ""
        }`
      : null,
    lastReview: latestReview
      ? {
          reviewId: latestReview.reviewId || latestReviewMeta?.reviewId,
          stageId: latestReview.stageId || latestReviewMeta?.stageId,
          at: latestReview.updatedAt || latestReviewMeta?.updatedAt || null,
          provider: latestReview.provider || latestReview.decision?.provider || null,
          model: latestReview.model || latestReview.decision?.model || null,
        }
      : null,
    reviewDecision: decision,
    deterministicValidation: validationResult,
    humanReviewRequired:
      humanRequired === true ? "YES" : humanRequired === false ? "NO" : null,
    discordDelivery: lastDelivery
      ? `${lastDelivery.ok ? "OK" : "FAIL"} · ${lastDelivery.mode || "n/a"} · ${
          lastDelivery.detail || ""
        }`.slice(0, 120)
      : "NONE",
    nextApprovedStage:
      checkpoint?.nextApprovedStage ||
      approved[0]?.id ||
      null,
    detail: stages.length ? null : "NO DATA — run npm run dev-orchestrator:status once",
    note: "Read-only development status. No production-control buttons. No bypass of roadmap policy. OpenAI reviewer is advisory; deterministic policy is authority.",
  };
}

export function readAnalytics() {
  const status = getRickOnlineStatus();
  if (!status.online) {
    return { status: status.status, snapshots: [], anomalies: [], goals: [], detail: status.detail };
  }
  const store = safeReadJson(path.join(memoryRoot(), "analytics", "store.json"), {
    snapshots: [],
    anomalies: [],
    goals: [],
    observations: [],
  });
  const snapshots = (store.snapshots || []).slice(0, 20);
  const anomalies = (store.anomalies || []).slice(0, 30);
  const goals = (store.goals || []).slice(0, 20);
  const dataQuality = store.dataQuality || store.quality || null;
  cacheSet("analytics", { snapshots, anomalies, goals, dataQuality });
  return {
    status: "CONNECTED",
    snapshots,
    anomalies,
    goals,
    dataQuality,
    detail:
      snapshots.length || anomalies.length || goals.length ? null : "NO DATA",
  };
}

export function readApprovals() {
  const status = getRickOnlineStatus();
  if (!status.online) return { status: status.status, approvals: [], detail: status.detail };
  const mem = memoryRoot();
  const files = [
    path.join(mem, "rick-approvals.json"),
    path.join(mem, "rick-tool-approvals.json"),
  ];
  const approvals = [];
  for (const f of files) {
    const data = safeReadJson(f, null);
    if (!data) continue;
    const list = Array.isArray(data) ? data : data.approvals || data.pending || [];
    for (const a of list) {
      approvals.push({
        id: a.id,
        title: a.title || a.action || a.tool || a.id,
        status: a.status || "PENDING",
        risk: a.risk || a.level || null,
        createdAt: a.createdAt || a.at || null,
        detail: a.detail || a.reason || null,
        source: path.basename(f),
      });
    }
  }
  cacheSet("approvals", approvals);
  return { status: "CONNECTED", approvals, detail: approvals.length ? null : "NO DATA" };
}

export function readActivity() {
  const status = getRickOnlineStatus();
  const events = [];
  if (status.online) {
    const mem = memoryRoot();
    const sources = [
      path.join(mem, "control-deck-analytics", "events.jsonl"),
      path.join(mem, "feedback", "events.jsonl"),
      path.join(mem, "system-events.jsonl"),
    ];
    for (const f of sources) {
      if (!existsSync(f)) continue;
      try {
        const lines = readFileSync(f, "utf8").trim().split("\n").slice(-40);
        for (const line of lines) {
          try {
            const ev = JSON.parse(redactSecretsInText(line));
            events.push({
              at: ev.at || ev.createdAt || null,
              type: ev.type || ev.kind || "EVENT",
              detail: redactSecretsInText(JSON.stringify(ev)).slice(0, 240),
              source: path.basename(path.dirname(f)) + "/" + path.basename(f),
            });
          } catch {
            /* skip */
          }
        }
      } catch {
        /* skip */
      }
    }
  }
  // Always include local Control Deck system events
  const local = getDb()
    .prepare(`SELECT kind, detail, at FROM system_events ORDER BY id DESC LIMIT 30`)
    .all();
  for (const e of local) {
    events.push({
      at: e.at,
      type: e.kind,
      detail: redactSecretsInText(e.detail || ""),
      source: "control-deck",
    });
  }
  events.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return {
    status: status.online ? "CONNECTED" : status.status,
    events: events.slice(0, 80),
    detail: events.length ? null : "NO DATA",
  };
}

export function readOverview() {
  const conn = getRickOnlineStatus();
  if (!conn.online) {
    return {
      status: conn.status,
      online: false,
      detail: conn.detail,
      autonomyMode: null,
      activeTasks: null,
      queuedTasks: null,
      blockedTasks: null,
      activeWorkers: null,
      latestScout: null,
      latestResearch: null,
      latestSoftwareProject: null,
      waitingApprovals: null,
      latestAnalyticsSync: null,
      securityStatus: null,
    };
  }
  const tasks = readTasks().tasks;
  const workers = readWorkers().workers;
  const research = readResearch().runs;
  const approvals = readApprovals().approvals;
  const projects = readProjects().projects.filter((p) => p.kind === "software");
  const autonomy = safeReadJson(
    path.join(memoryRoot(), "rick-autonomy-enforcement.json"),
    null,
  );
  const scoutFiles = listJsonFiles(path.join(memoryRoot(), "scout-runs"), 1);
  const latestScout = scoutFiles[0]
    ? safeReadJson(scoutFiles[0].path, { id: scoutFiles[0].file })
    : null;
  const cdSync = safeReadJson(
    path.join(memoryRoot(), "control-deck-analytics", "latest-sync.json"),
    null,
  );
  const cyber = safeReadJson(path.join(memoryRoot(), "cyber", "status.json"), null);

  const activeTasks = tasks.filter((t) =>
    /active|running|in_progress/i.test(String(t.status)),
  ).length;
  const queuedTasks = tasks.filter((t) => /queue|pending|waiting/i.test(String(t.status))).length;
  const blockedTasks = tasks.filter((t) => /block/i.test(String(t.status)) || t.blockedReason).length;
  const activeWorkers = workers.filter((w) =>
    /active|busy|running|online/i.test(String(w.status)),
  ).length;

  return {
    status: "CONNECTED",
    online: true,
    detail: conn.detail,
    autonomyMode: autonomy?.mode || autonomy?.level || autonomy?.status || "UNKNOWN",
    activeTasks,
    queuedTasks,
    blockedTasks,
    activeWorkers,
    latestScout: latestScout
      ? { id: latestScout.id, at: latestScout.finishedAt || latestScout.at || null }
      : null,
    latestResearch: research[0]
      ? { id: research[0].id, question: research[0].question, status: research[0].status }
      : null,
    latestSoftwareProject: projects[0] || null,
    waitingApprovals: approvals.filter((a) => /pending|waiting/i.test(String(a.status))).length,
    latestAnalyticsSync: cdSync,
    securityStatus: cyber?.status || cyber?.overall || "UNKNOWN",
  };
}

export function syncRickCache() {
  const started = Date.now();
  const overview = readOverview();
  readTasks();
  readWorkers();
  readProjects();
  readResearch();
  readTrends();
  readOpportunities();
  readAnalytics();
  readApprovals();
  readActivity();
  settingSet("rick_last_sync_at", new Date().toISOString());
  return {
    ok: overview.online,
    durationMs: Date.now() - started,
    status: overview.status,
  };
}

export function getCachedOrEmpty(key) {
  return cacheGet(key);
}
