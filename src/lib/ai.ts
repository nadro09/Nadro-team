import { env } from "./env";

export type ChatRole = "system" | "user" | "assistant" | "tool";

export type ToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

export type ChatMessage = {
  role: ChatRole;
  content: string;
  tool_call_id?: string;
  tool_calls?: ToolCall[];
};

export type ToolSchema = {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

export type CompletionResult = {
  content: string;
  toolCalls: ToolCall[];
  usage: { tokensIn: number; tokensOut: number; costUsd: number };
  model: string;
};

export class AiNotConfiguredError extends Error {
  constructor() {
    super(
      "The workspace's own AI runtime is not configured. Start the local model service (AI_BASE_URL) to enable generation.",
    );
    this.name = "AiNotConfiguredError";
  }
}

export class AiRequestError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = "AiRequestError";
    this.status = status;
  }
}

// Published list prices per 1M tokens; unknown models record 0 rather than a guess.
const PRICING: Record<string, { in: number; out: number }> = {
  "gpt-4o": { in: 2.5, out: 10 },
  "gpt-4o-mini": { in: 0.15, out: 0.6 },
  "gpt-4.1": { in: 2, out: 8 },
  "gpt-4.1-mini": { in: 0.4, out: 1.6 },
  "claude-3-5-sonnet-latest": { in: 3, out: 15 },
  "claude-sonnet-4-20250514": { in: 3, out: 15 },
};

export function estimateCost(model: string, tokensIn: number, tokensOut: number) {
  const price = PRICING[model];
  if (!price) return 0;
  return (tokensIn / 1_000_000) * price.in + (tokensOut / 1_000_000) * price.out;
}

export function aiConfigured() {
  return env.ai.configured;
}

export function aiStatus() {
  return {
    configured: env.ai.configured,
    baseUrl: env.ai.baseUrl,
    model: env.ai.model,
    searchConfigured: env.search.configured,
  };
}

export async function chatComplete(opts: {
  messages: ChatMessage[];
  tools?: ToolSchema[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
  json?: boolean;
  signal?: AbortSignal;
}): Promise<CompletionResult> {
  if (!env.ai.configured) throw new AiNotConfiguredError();
  const model = opts.model && opts.model !== "default" ? opts.model : env.ai.model;

  const body: Record<string, unknown> = {
    model,
    messages: opts.messages,
    temperature: opts.temperature ?? 0.3,
    max_tokens: opts.maxTokens ?? 2000,
  };
  if (opts.tools?.length) {
    body.tools = opts.tools;
    body.tool_choice = "auto";
  }
  if (opts.json) body.response_format = { type: "json_object" };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90_000);
  const abort = () => controller.abort();
  opts.signal?.addEventListener("abort", abort);

  let res: Response;
  try {
    res = await fetch(`${env.ai.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.ai.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timeout);
    opts.signal?.removeEventListener("abort", abort);
    throw new AiRequestError(
      `Could not reach the AI provider at ${env.ai.baseUrl}: ${
        err instanceof Error ? err.message : "network error"
      }`,
      502,
    );
  }
  clearTimeout(timeout);
  opts.signal?.removeEventListener("abort", abort);

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new AiRequestError(
      `AI provider returned ${res.status}: ${text.slice(0, 400)}`,
      res.status === 401 ? 401 : 502,
    );
  }

  const json = (await res.json()) as {
    choices?: { message?: { content?: string | null; tool_calls?: ToolCall[] } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const choice = json.choices?.[0]?.message;
  const tokensIn = json.usage?.prompt_tokens ?? 0;
  const tokensOut = json.usage?.completion_tokens ?? 0;

  return {
    content: choice?.content ?? "",
    toolCalls: choice?.tool_calls ?? [],
    usage: { tokensIn, tokensOut, costUsd: estimateCost(model, tokensIn, tokensOut) },
    model,
  };
}

export async function jsonComplete<T>(opts: {
  system: string;
  user: string;
  model?: string;
}): Promise<T> {
  const result = await chatComplete({
    messages: [
      { role: "system", content: opts.system },
      { role: "user", content: opts.user },
    ],
    model: opts.model,
    json: true,
    temperature: 0.2,
    maxTokens: 2500,
  });
  const text = result.content.trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  const slice = start >= 0 && end > start ? text.slice(start, end + 1) : text;
  try {
    return JSON.parse(slice) as T;
  } catch {
    throw new AiRequestError("The model returned a response that was not valid JSON.");
  }
}
