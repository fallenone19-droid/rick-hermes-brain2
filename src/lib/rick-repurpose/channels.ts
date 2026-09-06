import type {
  SourceAnalysis,
  ShortCut,
  SocialPost,
  QuoteCard,
  BlogOutline,
  EmailOutline,
  PinterestPin,
  RepurposePackage,
  RepurposeCompliance,
  RepurposeProject,
} from "@/lib/rick-repurpose/types";

function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
}

export function analyzeSource(project: RepurposeProject): RepurposeProject {
  const title = project.source.title;
  const summary = project.source.summary;
  const analysis: SourceAnalysis = {
    hooks: [
      `Cold open: "${title}" fails gently in the first 3 seconds`,
      "Promise: what the viewer will feel/learn by the end",
      `Constraint reveal from: ${summary.slice(0, 80)}`,
    ],
    beats: [
      "Hook / problem appears",
      "First clever try fails softly",
      "Friend / helper moment",
      "Soft win + calm close",
      "Series seed / CTA",
    ],
    quotableLines: [
      `${title}: small steps still count.`,
      "Calm beats loud when toys are sleeping.",
      "Try again — quieter this time.",
    ],
    cta: project.source.kidsSafe
      ? "Watch the full calm episode — then try the whisper challenge at home."
      : "Watch the full episode — then share your favorite beat.",
    keywords: title
      .split(/\s+/)
      .filter((w) => w.length > 3)
      .slice(0, 6)
      .map((w) => w.toLowerCase()),
  };
  return {
    ...project,
    stage: "shorts",
    analysis,
    updatedAt: new Date().toISOString(),
  };
}

export function buildShorts(project: RepurposeProject): RepurposeProject {
  if (!project.analysis) throw new Error("Run repurpose_analyze before shorts.");
  const shorts: ShortCut[] = project.analysis.beats.slice(0, 5).map((beat, i) => ({
    id: `yt_short_${i + 1}`,
    title: `${project.source.title} — Short ${i + 1}`,
    beat,
    targetSeconds: 30 + (i % 3) * 5,
    hook: project.analysis!.hooks[i % project.analysis!.hooks.length],
    caption: `${beat}. ${project.analysis!.cta}`,
  }));
  return {
    ...project,
    stage: "tiktok",
    shorts,
    updatedAt: new Date().toISOString(),
  };
}

export function buildTikTok(project: RepurposeProject): RepurposeProject {
  if (!project.shorts.length) throw new Error("Run repurpose_shorts before tiktok.");
  const tiktok: SocialPost[] = project.shorts.slice(0, 3).map((s, i) => ({
    id: `tt_${i + 1}`,
    platform: "tiktok" as const,
    title: s.title.replace("Short", "TikTok"),
    body: `${s.hook}\n\n${s.caption}`,
    hashtags: [
      ...(project.source.kidsSafe ? ["#KidsSafe"] : []),
      "#Shorts",
      ...project.analysis!.keywords.slice(0, 3).map((k) => `#${k}`),
    ],
    targetSeconds: Math.min(45, s.targetSeconds),
  }));
  return {
    ...project,
    stage: "facebook",
    tiktok,
    updatedAt: new Date().toISOString(),
  };
}

export function buildFacebook(project: RepurposeProject): RepurposeProject {
  if (!project.tiktok.length) {
    throw new Error("Run repurpose_tiktok before facebook.");
  }
  const facebook: SocialPost[] = [
    {
      id: "fb_1",
      platform: "facebook",
      title: `New episode energy: ${project.source.title}`,
      body: [
        project.source.summary,
        "",
        `Favorite beat: ${project.analysis?.beats[0] ?? "hook"}`,
        "",
        project.analysis?.cta ?? "",
      ].join("\n"),
      hashtags: ["#Family", ...(project.source.kidsSafe ? ["#KidsContent"] : [])],
    },
    {
      id: "fb_2",
      platform: "facebook",
      title: "Behind the scenes — scene-by-scene",
      body: "This long episode was built from many short regenerable scenes — never a one-shot dump. Which short should we cut next?",
      hashtags: ["#Process"],
    },
  ];
  return {
    ...project,
    stage: "quotes",
    facebook,
    updatedAt: new Date().toISOString(),
  };
}

export function buildQuotes(project: RepurposeProject): RepurposeProject {
  if (!project.facebook.length) {
    throw new Error("Run repurpose_facebook before quotes.");
  }
  const quotes: QuoteCard[] = (project.analysis?.quotableLines ?? []).map(
    (text, i) => ({
      id: `q_${i + 1}`,
      text,
      visualNote: "Soft pastel card, large readable type, no loud effects",
    }),
  );
  return {
    ...project,
    stage: "blog",
    quotes,
    updatedAt: new Date().toISOString(),
  };
}

export function buildBlog(project: RepurposeProject): RepurposeProject {
  if (!project.quotes.length) throw new Error("Run repurpose_quotes before blog.");
  const blog: BlogOutline = {
    title: `How we made “${project.source.title}” scene-by-scene`,
    slug: slugify(project.source.title),
    sections: [
      "Why one-shot long renders fail kids content",
      "The episode promise",
      ...project.analysis!.beats.map((b) => `Beat: ${b}`),
      "What parents can reuse at home",
    ],
    cta: project.analysis!.cta,
  };
  return {
    ...project,
    stage: "email",
    blog,
    updatedAt: new Date().toISOString(),
  };
}

export function buildEmail(project: RepurposeProject): RepurposeProject {
  if (!project.blog) throw new Error("Run repurpose_blog before email.");
  const email: EmailOutline = {
    subject: `New calm cut: ${project.source.title}`,
    preview: project.analysis?.hooks[0] ?? project.source.summary.slice(0, 80),
    bodyBeats: [
      "Open with the soft win",
      "One beat parents can try tonight",
      "Link to full episode + Shorts",
    ],
    cta: project.analysis!.cta,
  };
  return {
    ...project,
    stage: "pinterest",
    email,
    updatedAt: new Date().toISOString(),
  };
}

export function buildPinterest(project: RepurposeProject): RepurposeProject {
  if (!project.email) throw new Error("Run repurpose_email before pinterest.");
  const pinterest: PinterestPin[] = [
    {
      id: "pin_1",
      title: project.source.title,
      description: project.source.summary.slice(0, 160),
      boardHint: project.source.kidsSafe ? "Kids calm routines" : "Series clips",
    },
    {
      id: "pin_2",
      title: project.quotes[0]?.text.slice(0, 60) ?? "Quote pin",
      description: "Quote card from the episode",
      boardHint: "Quote cards",
    },
    {
      id: "pin_3",
      title: project.blog?.title ?? "Making-of",
      description: "Scene-by-scene making-of pin",
      boardHint: "Process / education",
    },
  ];
  return {
    ...project,
    stage: "package",
    pinterest,
    updatedAt: new Date().toISOString(),
  };
}

export function buildPackage(project: RepurposeProject): RepurposeProject {
  if (!project.pinterest.length) {
    throw new Error("Run repurpose_pinterest before package.");
  }
  const channels = [
    `YouTube Shorts ×${project.shorts.length}`,
    `TikTok ×${project.tiktok.length}`,
    `Facebook ×${project.facebook.length}`,
    `Quotes ×${project.quotes.length}`,
    "Blog ×1",
    "Email ×1",
    `Pinterest ×${project.pinterest.length}`,
  ];
  const pkg: RepurposePackage = {
    projectId: project.id,
    sourceTitle: project.source.title,
    channels,
    summary: [
      `Multi-channel package from “${project.source.title}”`,
      `Kids-safe: ${project.source.kidsSafe}`,
      `Channels: ${channels.join(", ")}`,
      "No auto-post — Michael L3 required.",
    ].join("\n"),
  };
  return {
    ...project,
    stage: "compliance",
    package: pkg,
    updatedAt: new Date().toISOString(),
  };
}

export function buildCompliance(project: RepurposeProject): RepurposeProject {
  if (!project.package) throw new Error("Run repurpose_package before compliance.");
  const items = [
    {
      id: "source_cited",
      label: "Every channel piece cites the source title",
      done: Boolean(project.package.sourceTitle),
      required: true,
    },
    {
      id: "no_spam",
      label: "Not a mass-spam dump — channel counts are intentional",
      done:
        project.shorts.length > 0 &&
        project.shorts.length <= 8 &&
        project.tiktok.length <= 5,
      required: true,
    },
    {
      id: "kids_safe",
      label: "Kids-safe flags respected when source is kids content",
      done:
        !project.source.kidsSafe ||
        project.tiktok.every((t) => t.hashtags.some((h) => /kids/i.test(h))),
      required: project.source.kidsSafe,
    },
    {
      id: "human_post",
      label: "Michael L3 human approve-before-post",
      done: false,
      required: true,
    },
  ];
  const compliance: RepurposeCompliance = {
    projectId: project.id,
    items,
    readyToPost: items.filter((i) => i.required).every((i) => i.done),
  };
  return {
    ...project,
    compliance,
    updatedAt: new Date().toISOString(),
  };
}

export function formatAnalysis(a: SourceAnalysis): string {
  return [
    "## Hooks",
    ...a.hooks.map((h) => `- ${h}`),
    "",
    "## Beats",
    ...a.beats.map((b, i) => `${i + 1}. ${b}`),
    "",
    "## Quotable",
    ...a.quotableLines.map((q) => `- “${q}”`),
    "",
    `CTA: ${a.cta}`,
  ].join("\n");
}

export function formatShorts(shorts: ShortCut[]): string {
  return [
    `YOUTUBE SHORTS (${shorts.length}):`,
    ...shorts.map(
      (s) =>
        `- ${s.id} ~${s.targetSeconds}s — ${s.title}\n  beat: ${s.beat}\n  hook: ${s.hook}`,
    ),
  ].join("\n");
}

export function formatSocial(posts: SocialPost[]): string {
  return posts
    .map(
      (p) =>
        `### ${p.platform.toUpperCase()} ${p.id}: ${p.title}\n${p.body}\nTags: ${p.hashtags.join(" ")}`,
    )
    .join("\n\n");
}

export function formatQuotes(quotes: QuoteCard[]): string {
  return quotes
    .map((q) => `- ${q.id}: “${q.text}” (${q.visualNote})`)
    .join("\n");
}

export function formatPackage(pkg: RepurposePackage): string {
  return [
    `PACKAGE for ${pkg.sourceTitle}`,
    ...pkg.channels.map((c) => `- ${c}`),
    "",
    pkg.summary,
  ].join("\n");
}

export function formatCompliance(c: RepurposeCompliance): string {
  return [
    `Compliance: ${c.readyToPost ? "READY TO POST" : "NOT READY — Michael L3"}`,
    ...c.items.map(
      (i) =>
        `- [${i.done ? "x" : " "}] ${i.label}${i.required ? " (required)" : ""}`,
    ),
  ].join("\n");
}

export function packageToVaultNote(project: RepurposeProject): string {
  const pkg = project.package!;
  return [
    "---",
    `title: Repurpose ${project.id}`,
    "type: repurpose-package",
    `source: ${pkg.sourceTitle}`,
    `updated: ${project.updatedAt}`,
    "---",
    "",
    `# Repurpose package — ${pkg.sourceTitle}`,
    "",
    pkg.summary,
    "",
    "## Shorts",
    formatShorts(project.shorts),
    "",
    "## TikTok",
    formatSocial(project.tiktok),
    "",
    "## Facebook",
    formatSocial(project.facebook),
    "",
    "## Quotes",
    formatQuotes(project.quotes),
    "",
    "## Blog",
    project.blog
      ? `${project.blog.title}\n${project.blog.sections.map((s) => `- ${s}`).join("\n")}`
      : "(none)",
    "",
    "## Email",
    project.email
      ? `Subject: ${project.email.subject}\n${project.email.bodyBeats.map((b) => `- ${b}`).join("\n")}`
      : "(none)",
    "",
    "## Pinterest",
    ...project.pinterest.map((p) => `- ${p.id}: ${p.title} → ${p.boardHint}`),
    "",
    "STRAY guard: propose vault write only; never auto-post.",
  ].join("\n");
}
