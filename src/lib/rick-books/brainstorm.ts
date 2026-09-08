/**
 * Brainstorming options with tradeoffs — Stage 2 planning only.
 */
import type { AuthorInterview } from "./stage2-contracts";

export function brainstormOptions(interview: AuthorInterview): {
  text: string;
  options: Array<{ topic: string; choices: string[]; tradeoffs: string[] }>;
} {
  const isFiction = !/NONFICTION/i.test(String(interview.selected.bookType));
  const options = isFiction
    ? [
        {
          topic: "Antagonist approaches",
          choices: [
            "Institutional cover-up (admin + unknown actor)",
            "Personal rival who believes they are protecting people",
            "Systemic pressure without a single villain",
          ],
          tradeoffs: [
            "Institutional = clearer external stakes, more research",
            "Rival = stronger interpersonal heat, risk of melodrama",
            "Systemic = thematically rich, harder climax personification",
          ],
        },
        {
          topic: "Ending directions",
          choices: [
            "Partial exposure + personal cost (bittersweet)",
            "Full reveal with costly justice",
            "Open investigative thread into Book 2 (only if series)",
          ],
          tradeoffs: [
            "Bittersweet often fits thriller honesty",
            "Full justice can feel tidy for market; may undercut theme",
            "Open ending risks incomplete Book 1 unless series intentional",
          ],
        },
        {
          topic: "Middle structure",
          choices: [
            "Investigation ladder with midpoint false victory",
            "Dual timeline (present + buried past)",
            "Pressure-cooker closed setting escalation",
          ],
          tradeoffs: [
            "Ladder is clearest for pacing",
            "Dual timeline needs strict knowledge-state discipline",
            "Closed setting intensifies but can feel thin if cast is small",
          ],
        },
      ]
    : [
        {
          topic: "Framework approaches",
          choices: [
            "Audit → Constraint → Practice → Review",
            "Problem → Myth-bust → Method → Maintenance",
            "Case-led chapters with a thin unifying model",
          ],
          tradeoffs: [
            "Audit path is operational, less 'branded science'",
            "Myth-bust risks strawmen if evidence thin",
            "Case-led is readable but weaker framework novelty",
          ],
        },
      ];

  const text = [
    "Brainstorm (choose / combine / reject / defer):",
    ...options.flatMap((o) => [
      "",
      `## ${o.topic}`,
      ...o.choices.map((c, i) => `${i + 1}. ${c}`),
      "Tradeoffs:",
      ...o.tradeoffs.map((t) => `- ${t}`),
    ]),
    "",
    "No manuscript prose. Planning options only.",
  ].join("\n");

  return { text, options };
}
