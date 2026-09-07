"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Brain,
  Cloud,
  Copy,
  Loader2,
  Radio,
  Send,
  Server,
  Sparkles,
  Wrench,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type {
  AgentEvent,
  ChatMessage,
  ConnectionConfig,
  ProviderMode,
  SkillSummary,
} from "@/lib/types";
import { cn } from "@/lib/utils";

type UiMessage = {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  tools?: Array<{ name: string; result?: string }>;
};

const STORAGE_KEY = "hermes-brain-connection";

export function BrainCockpit() {
  const [mode, setMode] = useState<ProviderMode>("cloud");
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("glm-5.3");
  const [customBase, setCustomBase] = useState(false);
  const [status, setStatus] = useState("Ollama Cloud — add your API key and Test link");
  const [connected, setConnected] = useState(false);
  const [models, setModels] = useState<Array<{ id: string; name: string }>>([]);
  const [skills, setSkills] = useState<SkillSummary[]>([]);
  const [messages, setMessages] = useState<UiMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "Rick foundation mode: Phase 0–9 (Core + Obsidian + Research + Book + Video + Repurpose + Coding + Website + Etsy + Opportunity). One-shot 30-min videos, factory dumps, random MMO lists, Phase 10+, and whole-book dumps are STRAY. Paste your Ollama Cloud key, Test link, then try opp_start, etsy_start, or site_start — scored opportunities only, never invent revenue or auto-start factories.",
    },
  ]);
  const [panel, setPanel] = useState<"chat" | "export">("chat");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [exportYaml, setExportYaml] = useState("");
  const [exportEnv, setExportEnv] = useState("");
  const [foundation, setFoundation] = useState<{
    activePhase: string;
    nextPhase: string;
    verifyOk: boolean;
    factoriesBlocked: boolean;
    strayRule: string;
  } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const config: ConnectionConfig = useMemo(
    () => ({
      mode,
      apiKey: apiKey || undefined,
      baseUrl: customBase ? baseUrl || undefined : undefined,
      model,
    }),
    [mode, apiKey, baseUrl, customBase, model],
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        mode?: ProviderMode;
        apiKey?: string;
        baseUrl?: string;
        model?: string;
        customBase?: boolean;
      };
      if (saved.mode) setMode(saved.mode);
      // Cyber Stage 1: never restore API keys from browser storage
      if (saved.apiKey) {
        try {
          const cleaned = { ...saved };
          delete cleaned.apiKey;
          localStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned));
        } catch {
          /* ignore */
        }
      }
      if (saved.baseUrl) setBaseUrl(saved.baseUrl);
      if (saved.model) setModel(saved.model);
      if (saved.customBase) setCustomBase(saved.customBase);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    // Persist non-secret connection prefs only — never apiKey / tokens
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ mode, baseUrl, model, customBase }),
    );
  }, [mode, baseUrl, model, customBase]);

  useEffect(() => {
    void refreshSkills();
    void refreshFoundation();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  async function refreshFoundation() {
    try {
      const res = await fetch("/api/foundation");
      if (!res.ok) return;
      const data = (await res.json()) as {
        activePhase: string;
        nextPhase: string;
        verifyOk: boolean;
        factoriesBlocked: boolean;
        strayRule: string;
      };
      setFoundation(data);
    } catch {
      /* cockpit still works without foundation endpoint */
    }
  }

  async function refreshSkills() {
    const res = await fetch("/api/config");
    const data = (await res.json()) as { skills: SkillSummary[] };
    setSkills(data.skills ?? []);
  }

  async function probe() {
    setStatus("Probing…");
    const res = await fetch("/api/health", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(config),
    });
    const data = (await res.json()) as {
      ok: boolean;
      message: string;
    };
    setConnected(data.ok);
    setStatus(data.message);
    if (data.ok) await loadModels();
  }

  async function loadModels() {
    const res = await fetch("/api/models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(config),
    });
    const data = (await res.json()) as {
      models?: Array<{ id: string; name: string }>;
      recommended?: Array<{ id: string; label: string }>;
    };
    const list =
      data.models && data.models.length > 0
        ? data.models
        : (data.recommended ?? []).map((r) => ({ id: r.id, name: r.label }));
    setModels(list);
    if (list.length && !list.some((m) => m.id === model)) {
      setModel(list[0].id);
    }
  }

  async function loadExport() {
    const exportMode = mode === "demo" ? "cloud" : mode;
    const res = await fetch("/api/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: exportMode, model }),
    });
    const data = (await res.json()) as {
      configYaml: string;
      envExample: string;
    };
    setExportYaml(data.configYaml);
    setExportEnv(data.envExample);
  }

  async function send() {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft("");
    const userMsg: UiMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: text,
    };
    const history = [...messages, userMsg];
    setMessages(history);
    setBusy(true);

    const assistantId = crypto.randomUUID();
    setMessages((prev) => [
      ...prev,
      { id: assistantId, role: "assistant", content: "", tools: [] },
    ]);

    try {
      const chatMessages: ChatMessage[] = history
        .filter((m) => m.role === "user" || m.role === "assistant")
        .filter((m) => m.content)
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config, messages: chatMessages }),
      });

      if (!res.ok || !res.body) {
        throw new Error(`Chat failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as AgentEvent;
          applyEvent(assistantId, event);
        }
      }
      if (buffer.trim()) {
        applyEvent(assistantId, JSON.parse(buffer) as AgentEvent);
      }
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content:
                  err instanceof Error ? err.message : "Something went wrong",
              }
            : m,
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  function applyEvent(assistantId: string, event: AgentEvent) {
    if (event.type === "status") {
      setStatus(event.message);
      return;
    }
    if (event.type === "error") {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId ? { ...m, content: event.message } : m,
        ),
      );
      return;
    }
    if (event.type === "token") {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: m.content + event.text }
            : m,
        ),
      );
      return;
    }
    if (event.type === "tool_start") {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                tools: [...(m.tools ?? []), { name: event.name }],
              }
            : m,
        ),
      );
      return;
    }
    if (event.type === "tool_result") {
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== assistantId) return m;
          const tools = [...(m.tools ?? [])];
          for (let i = tools.length - 1; i >= 0; i--) {
            if (tools[i].name === event.name && tools[i].result == null) {
              tools[i] = { ...tools[i], result: event.result };
              break;
            }
          }
          return { ...m, tools };
        }),
      );
      return;
    }
    if (event.type === "done" && !event.message) {
      /* keep streamed content */
    }
  }

  async function openExport() {
    setPanel("export");
    await loadExport();
  }

  return (
    <section id="cockpit" className="relative z-10 mx-auto w-full max-w-6xl px-4 pb-24 pt-6 md:px-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs tracking-[0.22em] text-signal uppercase">
            Cockpit
          </p>
          <h2 className="font-display text-3xl tracking-tight text-ink md:text-4xl">
            Wire the brain
          </h2>
        </div>
        <Badge
          variant="outline"
          className={cn(
            "border-ink/15 bg-paper/70 font-mono text-[11px]",
            connected ? "text-signal" : "text-destructive",
          )}
        >
          <Radio className="size-3" />
          {connected ? "linked" : "offline"}
        </Badge>
      </div>

      {foundation && (
        <div className="mb-6 rounded-2xl border border-ink/10 bg-paper/80 px-4 py-3 shadow-[0_12px_40px_-36px_rgba(12,20,16,0.55)]">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-mono text-[10px]">
              {foundation.activePhase}
            </Badge>
            <Badge
              variant="outline"
              className={cn(
                "font-mono text-[10px]",
                foundation.verifyOk ? "text-signal" : "text-destructive",
              )}
            >
              verify {foundation.verifyOk ? "PASS" : "FAIL"}
            </Badge>
            {foundation.factoriesBlocked && (
              <Badge variant="outline" className="font-mono text-[10px] text-ink/70">
                factories STRAY
              </Badge>
            )}
          </div>
          <p className="mt-2 text-sm text-ink/70">
            Next: {foundation.nextPhase}
          </p>
          <p className="mt-1 font-mono text-[11px] text-ink/50">
            {foundation.strayRule}
          </p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="space-y-4 rounded-2xl border border-ink/10 bg-paper/80 p-4 shadow-[0_20px_60px_-40px_rgba(12,20,16,0.55)] backdrop-blur">
          <Tabs
            value={mode}
            onValueChange={(v) => setMode(v as ProviderMode)}
          >
            <TabsList className="grid w-full grid-cols-3 bg-ink/5">
              <TabsTrigger value="demo">Demo</TabsTrigger>
              <TabsTrigger value="cloud">Cloud</TabsTrigger>
              <TabsTrigger value="local">Local</TabsTrigger>
            </TabsList>
            <TabsContent value="demo" className="space-y-3 pt-3">
              <p className="text-sm text-ink/70">
                Explore skills and Hermes export without an API key. Live
                inference stays off.
              </p>
            </TabsContent>
            <TabsContent value="cloud" className="space-y-3 pt-3">
              <div className="space-y-1.5">
                <Label htmlFor="apiKey">Ollama Cloud API key</Label>
                <Input
                  id="apiKey"
                  type="password"
                  placeholder="ollama_…"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  className="font-mono text-xs"
                />
                <p className="text-xs text-ink/55">
                  Session-only — not saved in the browser. Prefer{" "}
                  <code className="font-mono text-[10px]">OLLAMA_API_KEY</code>{" "}
                  in server env. From{" "}
                  <a
                    className="underline underline-offset-2"
                    href="https://ollama.com/settings/keys"
                    target="_blank"
                    rel="noreferrer"
                  >
                    ollama.com/settings/keys
                  </a>
                </p>
              </div>
            </TabsContent>
            <TabsContent value="local" className="space-y-3 pt-3">
              <p className="text-sm text-ink/70">
                Talks to{" "}
                <code className="font-mono text-xs">127.0.0.1:11434/v1</code>.
                Pull a tool model like{" "}
                <code className="font-mono text-xs">gemma4:31b</code>.
              </p>
            </TabsContent>
          </Tabs>

          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="customBase" className="text-sm">
              Custom base URL
            </Label>
            <Switch
              id="customBase"
              checked={customBase}
              onCheckedChange={setCustomBase}
            />
          </div>
          {customBase && (
            <Input
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://ollama.com/v1"
              className="font-mono text-xs"
            />
          )}

          <div className="space-y-1.5">
            <Label>Model</Label>
            <Select value={model} onValueChange={setModel}>
              <SelectTrigger className="w-full font-mono text-xs">
                <SelectValue placeholder="Select model" />
              </SelectTrigger>
              <SelectContent>
                {(models.length
                  ? models
                  : [
                      { id: "glm-5.3", name: "glm-5.3" },
                      { id: "kimi-k2.7-code", name: "kimi-k2.7-code" },
                      { id: "deepseek-v4-flash", name: "deepseek-v4-flash" },
                      { id: "qwen3.5:397b", name: "qwen3.5:397b" },
                    ]
                ).map((m) => (
                  <SelectItem key={m.id} value={m.id} className="font-mono text-xs">
                    {m.id}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex gap-2">
            <Button onClick={() => void probe()} className="flex-1" size="sm">
              {mode === "cloud" ? (
                <Cloud className="size-3.5" />
              ) : mode === "local" ? (
                <Server className="size-3.5" />
              ) : (
                <Sparkles className="size-3.5" />
              )}
              Test link
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadModels()}
            >
              Models
            </Button>
          </div>

          <p className="rounded-lg bg-ink/[0.04] px-3 py-2 font-mono text-[11px] leading-relaxed text-ink/65">
            {status}
          </p>

          <Separator />

          <div>
            <div className="mb-2 flex items-center gap-2 text-sm font-medium">
              <Brain className="size-3.5 text-signal" />
              Brain skills
            </div>
            <ul className="space-y-2">
              {skills.map((s) => (
                <li
                  key={s.id}
                  className="rounded-lg border border-ink/8 bg-white/40 px-3 py-2"
                >
                  <div className="font-medium text-sm">{s.name}</div>
                  <div className="text-xs text-ink/60">{s.description}</div>
                </li>
              ))}
              {skills.length === 0 && (
                <li className="text-xs text-ink/50">No skills found yet.</li>
              )}
            </ul>
          </div>
        </aside>

        <div className="flex min-h-[560px] flex-col rounded-2xl border border-ink/10 bg-paper/90 shadow-[0_24px_80px_-48px_rgba(12,20,16,0.7)] backdrop-blur">
          <div className="flex items-center justify-between border-b border-ink/8 px-4 py-3">
            <div className="inline-flex rounded-lg bg-ink/5 p-[3px]">
              <button
                type="button"
                onClick={() => setPanel("chat")}
                className={cn(
                  "rounded-md px-3 py-1.5 text-sm font-medium transition",
                  panel === "chat"
                    ? "bg-paper text-ink shadow-sm"
                    : "text-ink/55 hover:text-ink",
                )}
              >
                Chat
              </button>
              <button
                type="button"
                onClick={() => void openExport()}
                className={cn(
                  "rounded-md px-3 py-1.5 text-sm font-medium transition",
                  panel === "export"
                    ? "bg-paper text-ink shadow-sm"
                    : "text-ink/55 hover:text-ink",
                )}
              >
                Hermes export
              </button>
            </div>
            <span className="hidden font-mono text-[11px] text-ink/45 sm:inline">
              {mode}/{model}
            </span>
          </div>

          {panel === "chat" ? (
            <div className="flex flex-1 flex-col">
              <ScrollArea className="h-[420px] flex-1 px-4 py-4">
                <div className="space-y-4">
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={cn(
                        "max-w-[92%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed",
                        m.role === "user"
                          ? "ml-auto bg-ink text-paper"
                          : "bg-ink/[0.04] text-ink",
                      )}
                    >
                      {m.tools && m.tools.length > 0 && (
                        <div className="mb-2 space-y-1">
                          {m.tools.map((t, i) => (
                            <div
                              key={`${t.name}-${i}`}
                              className="flex items-start gap-2 rounded-md bg-white/50 px-2 py-1 font-mono text-[11px] text-ink/70"
                            >
                              <Wrench className="mt-0.5 size-3 shrink-0 text-signal" />
                              <div>
                                <div>{t.name}</div>
                                {t.result && (
                                  <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap opacity-80">
                                    {t.result.slice(0, 400)}
                                  </pre>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="whitespace-pre-wrap">{m.content}</div>
                    </div>
                  ))}
                  {busy && (
                    <div className="flex items-center gap-2 text-xs text-ink/50">
                      <Loader2 className="size-3.5 animate-spin" />
                      Agent working…
                    </div>
                  )}
                  <div ref={bottomRef} />
                </div>
              </ScrollArea>

              <div className="border-t border-ink/8 p-3">
                <div className="flex gap-2">
                  <Textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Ask the brain — setup Hermes, list skills, remember a preference…"
                    className="min-h-[72px] resize-none bg-white/60"
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void send();
                      }
                    }}
                  />
                  <Button
                    size="icon-lg"
                    className="shrink-0 self-end"
                    disabled={busy || !draft.trim()}
                    onClick={() => void send()}
                  >
                    <Send className="size-4" />
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4 p-4">
              <div className="rounded-xl border border-ink/10 bg-signal/15 px-3 py-3 text-sm text-ink/85">
                <p className="font-medium">Already have Hermes installed?</p>
                <ol className="mt-2 list-decimal space-y-1 pl-4 text-ink/75">
                  <li>
                    On your machine:{" "}
                    <code className="font-mono text-xs">npm run setup:hermes</code>
                  </li>
                  <li>
                    Put{" "}
                    <code className="font-mono text-xs">OLLAMA_API_KEY</code> in{" "}
                    <code className="font-mono text-xs">~/.hermes/.env</code>{" "}
                    (keep base URL{" "}
                    <code className="font-mono text-xs">https://ollama.com/v1</code>)
                  </li>
                  <li>
                    <code className="font-mono text-xs">hermes model</code> →
                    Ollama Cloud → pick a{" "}
                    <code className="font-mono text-xs">:cloud</code> model
                  </li>
                  <li>
                    <code className="font-mono text-xs">hermes chat</code>
                  </li>
                </ol>
              </div>
              <p className="text-sm text-ink/70">
                Generated files for{" "}
                <code className="font-mono text-xs">~/.hermes/config.yaml</code>{" "}
                and{" "}
                <code className="font-mono text-xs">~/.hermes/.env</code>. Replace
                the absolute skills path with your local clone path if you
                copy-paste by hand.
              </p>
              <ExportBlock
                title="config.yaml"
                body={
                  exportYaml ||
                  "Loading export… hit Refresh if this stays empty."
                }
                onRefresh={() => void loadExport()}
              />
              <ExportBlock
                title=".env"
                body={exportEnv || ""}
                onRefresh={() => void loadExport()}
              />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function ExportBlock({
  title,
  body,
  onRefresh,
}: {
  title: string;
  body: string;
  onRefresh: () => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label className="font-mono text-xs">{title}</Label>
        <div className="flex gap-2">
          <Button variant="outline" size="xs" onClick={onRefresh}>
            Refresh
          </Button>
          <Button
            variant="outline"
            size="xs"
            onClick={() => void navigator.clipboard.writeText(body)}
          >
            <Copy className="size-3" />
            Copy
          </Button>
        </div>
      </div>
      <pre className="max-h-64 overflow-auto rounded-xl border border-ink/10 bg-ink/[0.03] p-3 font-mono text-[11px] leading-relaxed text-ink/80">
        {body}
      </pre>
    </div>
  );
}
