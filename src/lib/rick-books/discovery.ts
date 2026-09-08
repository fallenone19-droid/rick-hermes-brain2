import type { BookProject, DiscoveryAnswer } from "@/lib/rick-books/legacy-types";

export const DISCOVERY_QUESTIONS: Array<{ id: string; question: string }> = [
  { id: "audience", question: "Who is the primary reader (age band + need)?" },
  { id: "promise", question: "What promise does the book make in one sentence?" },
  {
    id: "format",
    question:
      "Format — picture book, early reader, chapter book, nonfiction guide, other?",
  },
  { id: "series", question: "One-off or series engine? If series, what repeats?" },
  {
    id: "differentiator",
    question: "What is the constraint twist or wedge that is NOT generic?",
  },
  {
    id: "outcome",
    question:
      "Business outcome — KDP, lead magnet, merch IP, training canon, other?",
  },
];

export function nextDiscoveryQuestion(
  project: BookProject,
): { id: string; question: string } | null {
  const answered = new Set(project.discovery.map((d) => d.questionId));
  return DISCOVERY_QUESTIONS.find((q) => !answered.has(q.id)) ?? null;
}

export function answerDiscovery(
  project: BookProject,
  questionId: string,
  answer: string,
): BookProject {
  const q = DISCOVERY_QUESTIONS.find((x) => x.id === questionId);
  if (!q) throw new Error(`Unknown discovery question: ${questionId}`);
  const entry: DiscoveryAnswer = {
    questionId,
    question: q.question,
    answer: answer.trim(),
  };
  const discovery = [
    ...project.discovery.filter((d) => d.questionId !== questionId),
    entry,
  ];
  const complete = DISCOVERY_QUESTIONS.every((dq) =>
    discovery.some((d) => d.questionId === dq.id && d.answer.length > 0),
  );
  return {
    ...project,
    discovery,
    stage: complete ? "market" : "discovery",
    updatedAt: new Date().toISOString(),
  };
}

export function formatDiscoveryStatus(project: BookProject): string {
  const next = nextDiscoveryQuestion(project);
  const lines = [
    `Project ${project.id} · stage=${project.stage}`,
    `Seed: ${project.seedIdea}`,
    "",
    "## Answers so far",
    ...(project.discovery.length
      ? project.discovery.map((d) => `- **${d.questionId}**: ${d.answer}`)
      : ["(none yet)"]),
  ];
  if (next) lines.push("", `## Next question (${next.id})`, next.question);
  else lines.push("", "Discovery complete → ready for `book_market`.");
  return lines.join("\n");
}
