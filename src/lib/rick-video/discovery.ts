import type { DiscoveryAnswer, VideoProject } from "@/lib/rick-video/types";

export const VIDEO_DISCOVERY_QUESTIONS: Array<{ id: string; question: string }> = [
  { id: "audience", question: "Who is the primary viewer (age band + need)?" },
  { id: "channel", question: "Channel goal — kids series, education, entertainment, hybrid?" },
  { id: "length", question: "Target length — short (≤60s), mid (3–8m), or long (8–15m) built from scenes?" },
  { id: "series", question: "One-off or series engine? If series, what repeats each episode?" },
  { id: "differentiator", question: "What constraint/twist makes this NOT generic kids content?" },
  { id: "compliance", question: "Kids/Made-for-Kids intent? Any YPP / COPPA constraints to respect from day one?" },
];

export function nextVideoDiscoveryQuestion(
  project: VideoProject,
): { id: string; question: string } | null {
  const answered = new Set(project.discovery.map((d) => d.questionId));
  return VIDEO_DISCOVERY_QUESTIONS.find((q) => !answered.has(q.id)) ?? null;
}

export function answerVideoDiscovery(
  project: VideoProject,
  questionId: string,
  answer: string,
): VideoProject {
  const q = VIDEO_DISCOVERY_QUESTIONS.find((x) => x.id === questionId);
  if (!q) throw new Error(`Unknown video discovery question: ${questionId}`);
  const entry: DiscoveryAnswer = {
    questionId,
    question: q.question,
    answer: answer.trim(),
  };
  const discovery = [
    ...project.discovery.filter((d) => d.questionId !== questionId),
    entry,
  ];
  const complete = VIDEO_DISCOVERY_QUESTIONS.every((dq) =>
    discovery.some((d) => d.questionId === dq.id && d.answer.length > 0),
  );
  return {
    ...project,
    discovery,
    stage: complete ? "research" : "discovery",
    updatedAt: new Date().toISOString(),
  };
}

export function formatVideoDiscoveryStatus(project: VideoProject): string {
  const next = nextVideoDiscoveryQuestion(project);
  const lines = [
    `Video project ${project.id} · stage=${project.stage}`,
    `Seed: ${project.seedIdea}`,
    "",
    "## Answers so far",
    ...(project.discovery.length
      ? project.discovery.map((d) => `- **${d.questionId}**: ${d.answer}`)
      : ["(none yet)"]),
  ];
  if (next) lines.push("", `## Next question (${next.id})`, next.question);
  else lines.push("", "Discovery complete → ready for `video_research`.");
  lines.push(
    "",
    "STRAY guard: this is Video Intelligence — not a one-shot 30-minute render.",
  );
  return lines.join("\n");
}
