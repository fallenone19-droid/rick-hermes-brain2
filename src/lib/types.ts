export type ProviderMode = "cloud" | "local" | "demo";

export type ConnectionConfig = {
  mode: ProviderMode;
  apiKey?: string;
  baseUrl?: string;
  model: string;
};

export type ChatMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
  name?: string;
};

export type ToolCall = {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
};

export type AgentEvent =
  | { type: "token"; text: string }
  | { type: "tool_start"; name: string; args: unknown }
  | { type: "tool_result"; name: string; result: string }
  | { type: "done"; message: string }
  | { type: "error"; message: string }
  | { type: "status"; message: string };

export type ModelInfo = {
  id: string;
  name: string;
  source: ProviderMode;
};

export type SkillSummary = {
  id: string;
  name: string;
  description: string;
  path: string;
  category: string;
};
