import {
  buildRickSystemPrompt,
  executeRickTool,
  RICK_CORE_TOOLS,
  classifyIntent,
  brainstormAcceptanceReply,
  isFactoryStray,
  strayReply,
} from "@/lib/rick-core";
import { authHeaders, resolveBaseUrl } from "@/lib/ollama";
import { OLLAMA_TIMEOUT_MS } from "@/lib/rick-cyber/ollama-policy";
import { safeErrorMessage } from "@/lib/rick-cyber/redact";
import type {
  AgentEvent,
  ChatMessage,
  ConnectionConfig,
  ToolCall,
} from "@/lib/types";

const MAX_TOOL_ROUNDS = 8;

export async function* runAgent(opts: {
  config: ConnectionConfig;
  messages: ChatMessage[];
}): AsyncGenerator<AgentEvent> {
  const { config } = opts;
  const lastUser = [...opts.messages].reverse().find((m) => m.role === "user");
  const userText = lastUser?.content?.trim() ?? "";

  if (userText && isFactoryStray(userText)) {
    const text = strayReply(userText);
    yield { type: "status", message: "Phase gate: STRAY blocked" };
    yield { type: "token", text };
    yield { type: "done", message: text };
    return;
  }

  if (config.mode === "demo") {
    yield* runDemo(opts.messages);
    return;
  }

  const system = await buildRickSystemPrompt(config.mode);
  const intent = userText ? classifyIntent(userText) : null;
  const systemWithIntent = intent
    ? `${system}\n\n## Current turn intent\n${JSON.stringify(intent)}`
    : system;

  const messages: ChatMessage[] = [
    { role: "system", content: systemWithIntent },
    ...opts.messages.filter((m) => m.role !== "system"),
  ];

  const base = resolveBaseUrl(config.mode, config.baseUrl);

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    yield {
      type: "status",
      message: `Rick Core thinking (round ${round + 1})…`,
    };

    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: authHeaders(config.apiKey),
      body: JSON.stringify({
        model: config.model,
        messages: messages.map(toOpenAIMessage),
        tools: RICK_CORE_TOOLS,
        tool_choice: "auto",
        stream: false,
        temperature: 0.4,
      }),
      signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS),
    });

    if (!res.ok) {
      const body = await res.text();
      yield {
        type: "error",
        message: `Ollama error (${res.status}): ${safeErrorMessage(body.slice(0, 500))}`,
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
      // Autonomy enforcement is inside executeRickTool → executeToolWithPolicy.
      // The model cannot skip the gate by omitting autonomy_gate.
      yield { type: "tool_start", name: call.function.name, args };
      const result = await executeRickTool(
        call.function.name,
        args,
        config.mode,
      );
      yield { type: "tool_result", name: call.function.name, result };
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

async function* runDemo(messages: ChatMessage[]): AsyncGenerator<AgentEvent> {
  const last = [...messages].reverse().find((m) => m.role === "user");
  const q = last?.content ?? "";
  const lower = q.toLowerCase();

  yield { type: "status", message: "Rick Core demo mode (no API key)…" };
  await sleep(250);

  if (isFactoryStray(q)) {
    const text = strayReply(q);
    yield { type: "token", text };
    yield { type: "done", message: text };
    return;
  }

  const intent = classifyIntent(q);
  if (intent.kind === "brainstorm" || /robot|children'?s story|kids book/i.test(q)) {
    yield {
      type: "tool_start",
      name: "classify_intent",
      args: { text: q },
    };
    yield {
      type: "tool_result",
      name: "classify_intent",
      result: JSON.stringify(intent, null, 2),
    };
    const text = brainstormAcceptanceReply(q);
    yield { type: "token", text };
    yield { type: "done", message: text };
    return;
  }

  if (lower.includes("core status") || lower.includes("verify")) {
    const { verifyCoreFoundation, formatVerify } = await import(
      "@/lib/rick-core/verify"
    );
    yield { type: "tool_start", name: "verify_core", args: {} };
    const result = formatVerify(await verifyCoreFoundation());
    yield { type: "tool_result", name: "verify_core", result };
    yield { type: "token", text: result };
    yield { type: "done", message: result };
    return;
  }

  if (lower.includes("skill")) {
    const { listSkills } = await import("@/lib/skills");
    yield { type: "tool_start", name: "list_skills", args: {} };
    const skills = await listSkills();
    const result = JSON.stringify(skills, null, 2);
    yield { type: "tool_result", name: "list_skills", result };
    const text = `Phase 0 demo — brain skills:\n\n${skills
      .map((s) => `• **${s.name}** (\`${s.id}\`) — ${s.description}`)
      .join("\n")}`;
    yield { type: "token", text };
    yield { type: "done", message: text };
    return;
  }

  const text = `I'm **Rick** in demo mode (Phase 0–9 foundation).

Active: conversation, intent, memory, tasks, tools, skills, routing, verification, approvals, Obsidian, Research, Book, Video, Repurpose, Coding, Website Intelligence, Etsy Business Engine, Opportunity Engine.
STRAY: one-shot 30-min videos, whole-book dumps, factory dumps, random MMO lists, Phase 10+.

Try:
- brainstorm a kids' robot story (intent test)
- opp_start / etsy_start / site_start / code_start / repurpose_start / video_discover / book_discover
- "core status" / verify

Add an Ollama Cloud key in Connect to go live.`;
  yield { type: "token", text };
  yield { type: "done", message: text };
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
