/**
 * Bounded OpenAI HTTP client for review-only chat completions.
 * Never logs or returns the API key. Fail closed on network/auth errors.
 */
export const OPENAI_API_HOST = "api.openai.com";
export const OPENAI_CHAT_COMPLETIONS_URL = `https://${OPENAI_API_HOST}/v1/chat/completions`;

export type OpenAIChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type OpenAIChatResult = {
  ok: boolean;
  status: "OK" | "NOT_CONFIGURED" | "NETWORK_BLOCKED" | "RATE_LIMITED" | "QUOTA" | "TIMEOUT" | "HTTP_ERROR" | "MALFORMED";
  model?: string;
  content?: string;
  error?: string;
  requiredDomain?: string;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
  httpStatus?: number;
};

function envPresent(name: string): boolean {
  const v = process.env[name];
  return typeof v === "string" && v.trim().length > 0;
}

/** Presence only — never return the secret value. */
export function openaiSecretStatus(): "PRESENT" | "ABSENT" {
  return envPresent("OPENAI_API_KEY") ? "PRESENT" : "ABSENT";
}

export function resolveOpenAIReviewModel(): string {
  const m = process.env.OPENAI_REVIEW_MODEL?.trim();
  return m && m.length > 0 ? m : "gpt-4.1-mini";
}

function classifyNetworkError(err: unknown): OpenAIChatResult {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  if (
    /enotfound|econnrefused|econnreset|network|fetch failed|certificate|blocked|egress|getaddrinfo/i.test(
      lower,
    )
  ) {
    return {
      ok: false,
      status: "NETWORK_BLOCKED",
      error: `OpenAI network blocked or unreachable: ${msg}`,
      requiredDomain: OPENAI_API_HOST,
    };
  }
  if (/timeout|aborted/i.test(lower)) {
    return {
      ok: false,
      status: "TIMEOUT",
      error: msg,
      requiredDomain: OPENAI_API_HOST,
    };
  }
  return {
    ok: false,
    status: "HTTP_ERROR",
    error: msg,
    requiredDomain: OPENAI_API_HOST,
  };
}

/**
 * Call OpenAI chat completions with JSON-object response format.
 * Key is read from env only at call time and never logged.
 */
export async function openaiChatCompletion(opts: {
  messages: OpenAIChatMessage[];
  model?: string;
  timeoutMs?: number;
  temperature?: number;
}): Promise<OpenAIChatResult> {
  if (!envPresent("OPENAI_API_KEY")) {
    return {
      ok: false,
      status: "NOT_CONFIGURED",
      error: "OPENAI_API_KEY absent",
      requiredDomain: OPENAI_API_HOST,
    };
  }

  const apiKey = process.env.OPENAI_API_KEY!.trim();
  const model = opts.model || resolveOpenAIReviewModel();
  const timeoutMs = opts.timeoutMs ?? 45_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(OPENAI_CHAT_COMPLETIONS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: opts.temperature ?? 0,
        response_format: { type: "json_object" },
        messages: opts.messages,
      }),
      signal: controller.signal,
    });

    const httpStatus = res.status;
    const text = await res.text();

    if (httpStatus === 429) {
      const quota =
        /insufficient_quota|quota|billing/i.test(text) ||
        /quota/i.test(text);
      return {
        ok: false,
        status: quota ? "QUOTA" : "RATE_LIMITED",
        model,
        error: quota
          ? "PROVIDER_QUOTA_EXHAUSTED"
          : "RATE_LIMITED",
        httpStatus,
        requiredDomain: OPENAI_API_HOST,
      };
    }

    if (!res.ok) {
      // Never echo response body (may contain request echoes); keep short.
      return {
        ok: false,
        status: "HTTP_ERROR",
        model,
        error: `OpenAI HTTP ${httpStatus}`,
        httpStatus,
        requiredDomain: OPENAI_API_HOST,
      };
    }

    let parsed: {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
      };
      model?: string;
    };
    try {
      parsed = JSON.parse(text) as typeof parsed;
    } catch {
      return {
        ok: false,
        status: "MALFORMED",
        model,
        error: "OpenAI response was not JSON",
        httpStatus,
      };
    }

    const content = parsed.choices?.[0]?.message?.content;
    if (!content || typeof content !== "string") {
      return {
        ok: false,
        status: "MALFORMED",
        model: parsed.model || model,
        error: "OpenAI response missing message content",
        httpStatus,
      };
    }

    return {
      ok: true,
      status: "OK",
      model: parsed.model || model,
      content,
      usage: {
        promptTokens: parsed.usage?.prompt_tokens,
        completionTokens: parsed.usage?.completion_tokens,
        totalTokens: parsed.usage?.total_tokens,
      },
      httpStatus,
    };
  } catch (e) {
    return classifyNetworkError(e);
  } finally {
    clearTimeout(timer);
  }
}

/** Probe whether api.openai.com is reachable (no auth required for DNS/TLS check). */
export async function probeOpenAINetwork(timeoutMs = 8_000): Promise<{
  ok: boolean;
  status: "PASS" | "FAIL";
  detail: string;
  requiredDomain: string;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // HEAD/GET to API root — expect 401/404 without key; connectivity is the goal.
    const res = await fetch(`https://${OPENAI_API_HOST}/v1/models`, {
      method: "GET",
      signal: controller.signal,
      headers: { Authorization: "Bearer probe-not-a-real-key" },
    });
    // Any HTTP response (incl. 401) means network path works.
    if (res.status > 0) {
      return {
        ok: true,
        status: "PASS",
        detail: `Reachable (HTTP ${res.status})`,
        requiredDomain: OPENAI_API_HOST,
      };
    }
    return {
      ok: false,
      status: "FAIL",
      detail: "No HTTP status from OpenAI",
      requiredDomain: OPENAI_API_HOST,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return {
      ok: false,
      status: "FAIL",
      detail: `Blocked or unreachable: ${msg}. Required domain: ${OPENAI_API_HOST}`,
      requiredDomain: OPENAI_API_HOST,
    };
  } finally {
    clearTimeout(timer);
  }
}
