import fs from "node:fs/promises";
import path from "node:path";
import {
  authHeaders,
  resolveBaseUrl,
} from "@/lib/ollama";
import { listSkills, readSkill } from "@/lib/skills";
import type {
  AgentEvent,
  ChatMessage,
  ConnectionConfig,
  ToolCall,
} from "@/lib/types";

const MEMORY_PATH = path.join(process.cwd(), ".hermes", "memory", "brain.json");
const MAX_TOOL_ROUNDS = 6;

const AGENT_TOOLS = [
  {
    type: "function",
    function: {
      name: "list_skills",
      description:
        "List Cursor-authored Hermes skills available in this brain repo.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "read_skill",
      description: "Read the full SKILL.md contents for a skill by id.",
      parameters: {
        type: "object",
        properties: {
          skill_id: {
            type: "string",
            description: "Skill folder name, e.g. cursor-brain",
          },
        },
        required: ["skill_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "remember",
      description: "Persist a short fact or preference into agent memory.",
      parameters: {
        type: "object",
        properties: {
          key: { type: "string" },
          value: { type: "string" },
        },
        required: ["key", "value"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "recall",
      description: "Recall a memory by key, or list all memories if key omitted.",
      parameters: {
        type: "object",
        properties: {
          key: { type: "string" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "hermes_export_hint",
      description:
        "Explain how to point Hermes CLI at this brain (cloud or local Ollama).",
      parameters: {
        type: "object",
        properties: {
          mode: {
            type: "string",
            enum: ["cloud", "local"],
          },
        },
        required: ["mode"],
        additionalProperties: false,
      },
    },
  },
] as const;

const SYSTEM_PROMPT = `You are Hermes Brain — the Cursor-authored mind for a Hermes Agent running on Ollama (cloud or local).

You help the user:
1. Configure Hermes + Ollama Cloud / local Ollama
2. Use and extend skills in this repo (.hermes/skills)
3. Remember durable preferences via the remember/recall tools
4. Design agent workflows they can run in Hermes CLI or this cockpit

Be concrete. Prefer short actionable steps over essays.
When uncertain about their machine, ask one clarifying question.
You have tools — use them when they help.`;

export async function* runAgent(opts: {
  config: ConnectionConfig;
  messages: ChatMessage[];
}): AsyncGenerator<AgentEvent> {
  const { config } = opts;

  if (config.mode === "demo") {
    yield* runDemo(opts.messages);
    return;
  }

  const messages: ChatMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...opts.messages.filter((m) => m.role !== "system"),
  ];

  const base = resolveBaseUrl(config.mode, config.baseUrl);

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    yield { type: "status", message: `Thinking (round ${round + 1})…` };

    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: authHeaders(config.apiKey),
      body: JSON.stringify({
        model: config.model,
        messages: messages.map(toOpenAIMessage),
        tools: AGENT_TOOLS,
        tool_choice: "auto",
        stream: false,
        temperature: 0.4,
      }),
    });

    if (!res.ok) {
      const body = await res.text();
      yield {
        type: "error",
        message: `Ollama error (${res.status}): ${body.slice(0, 500)}`,
      };
      return;
    }

    const data = (await res.json()) as {
      choices?: Array<{
        message?: {
          role?: string;
          content?: string | null;
          tool_calls?: ToolCall[];
        };
      }>;
      error?: { message?: string };
    };

    if (data.error?.message) {
      yield { type: "error", message: data.error.message };
      return;
    }

    const msg = data.choices?.[0]?.message;
    if (!msg) {
      yield { type: "error", message: "Empty response from model" };
      return;
    }

    const content = msg.content ?? "";
    const toolCalls = msg.tool_calls ?? [];

    messages.push({
      role: "assistant",
      content,
      tool_calls: toolCalls.length ? toolCalls : undefined,
    });

    if (toolCalls.length === 0) {
      if (content) yield { type: "token", text: content };
      yield { type: "done", message: content };
      return;
    }

    for (const call of toolCalls) {
      const args = safeParseArgs(call.function.arguments);
      yield {
        type: "tool_start",
        name: call.function.name,
        args,
      };
      const result = await executeTool(call.function.name, args);
      yield {
        type: "tool_result",
        name: call.function.name,
        result,
      };
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        name: call.function.name,
        content: result,
      });
    }
  }

  yield {
    type: "error",
    message: "Stopped after too many tool rounds. Try a more specific ask.",
  };
}

async function* runDemo(
  messages: ChatMessage[],
): AsyncGenerator<AgentEvent> {
  const last = [...messages].reverse().find((m) => m.role === "user");
  const q = last?.content?.toLowerCase() ?? "";

  yield { type: "status", message: "Demo brain online (no API key)…" };
  await sleep(350);

  if (q.includes("skill")) {
    yield { type: "tool_start", name: "list_skills", args: {} };
    const skills = await listSkills();
    const result = JSON.stringify(skills, null, 2);
    yield { type: "tool_result", name: "list_skills", result };
    const text = `In demo mode I can still read this repo's brain skills:\n\n${skills
      .map((s) => `• **${s.name}** (\`${s.id}\`) — ${s.description}`)
      .join("\n")}\n\nAdd an Ollama Cloud API key in Connect to run a live model.`;
    yield { type: "token", text };
    yield { type: "done", message: text };
    return;
  }

  const text = `I'm Hermes Brain in **demo mode**.

To go live:
1. Create a key at https://ollama.com/settings/keys
2. Paste it in Connect → Ollama Cloud
3. Pick a tool-capable cloud model (e.g. \`qwen3.5:cloud\`)

Or point at local Ollama (\`http://127.0.0.1:11434/v1\`) with a tool model like \`gemma4:31b\`.

Ask me about **skills**, Hermes setup, or say what you want this agent to do.`;
  yield { type: "token", text };
  yield { type: "done", message: text };
}

async function executeTool(
  name: string,
  args: Record<string, unknown>,
): Promise<string> {
  try {
    switch (name) {
      case "list_skills": {
        const skills = await listSkills();
        return JSON.stringify(skills, null, 2);
      }
      case "read_skill": {
        const id = String(args.skill_id ?? "");
        return await readSkill(id);
      }
      case "remember": {
        const key = String(args.key ?? "");
        const value = String(args.value ?? "");
        const mem = await loadMemory();
        mem[key] = { value, updatedAt: new Date().toISOString() };
        await saveMemory(mem);
        return JSON.stringify({ ok: true, key });
      }
      case "recall": {
        const mem = await loadMemory();
        const key = args.key != null ? String(args.key) : null;
        if (key) return JSON.stringify(mem[key] ?? null, null, 2);
        return JSON.stringify(mem, null, 2);
      }
      case "hermes_export_hint": {
        const mode = String(args.mode ?? "cloud");
        if (mode === "local") {
          return [
            "Hermes local Ollama:",
            "1. ollama serve && ollama pull gemma4:31b",
            "2. Copy hermes/config.local.yaml.example → ~/.hermes/config.yaml",
            "3. Run: npm run setup:hermes",
            "4. hermes chat",
          ].join("\n");
        }
        return [
          "Hermes Ollama Cloud:",
          "1. export OLLAMA_API_KEY=… and OLLAMA_BASE_URL=https://ollama.com/v1",
          "2. Copy hermes/config.cloud.yaml.example → ~/.hermes/config.yaml",
          "3. Point skills.external_dirs at this repo's .hermes/skills",
          "4. hermes model → Ollama Cloud → pick qwen3.5:cloud (or similar)",
          "5. hermes chat",
        ].join("\n");
      }
      default:
        return `Unknown tool: ${name}`;
    }
  } catch (err) {
    return `Tool error: ${err instanceof Error ? err.message : String(err)}`;
  }
}

async function loadMemory(): Promise<
  Record<string, { value: string; updatedAt: string }>
> {
  try {
    const raw = await fs.readFile(MEMORY_PATH, "utf8");
    return JSON.parse(raw) as Record<
      string,
      { value: string; updatedAt: string }
    >;
  } catch {
    return {};
  }
}

async function saveMemory(
  mem: Record<string, { value: string; updatedAt: string }>,
) {
  await fs.mkdir(path.dirname(MEMORY_PATH), { recursive: true });
  await fs.writeFile(MEMORY_PATH, JSON.stringify(mem, null, 2) + "\n", "utf8");
}

function toOpenAIMessage(m: ChatMessage) {
  if (m.role === "tool") {
    return {
      role: "tool" as const,
      content: m.content,
      tool_call_id: m.tool_call_id,
      name: m.name,
    };
  }
  if (m.role === "assistant" && m.tool_calls?.length) {
    return {
      role: "assistant" as const,
      content: m.content || null,
      tool_calls: m.tool_calls,
    };
  }
  return { role: m.role, content: m.content };
}

function safeParseArgs(raw: string): Record<string, unknown> {
  try {
    return JSON.parse(raw || "{}") as Record<string, unknown>;
  } catch {
    return {};
  }
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}
