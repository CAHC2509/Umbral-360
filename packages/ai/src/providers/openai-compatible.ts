import type { LlmChunk, LlmMessage, LlmProvider, LlmRequest, Pricing, ToolCall } from '../types';
import { ProviderError } from '../types';
import { readServerSentEvents } from './sse';

export type OpenAICompatibleOptions = {
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  pricing?: Pricing;
  headers?: Record<string, string>;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

type WireDelta = {
  content?: string | null;
  tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[];
};

type WireChunk = {
  choices?: { delta?: WireDelta; finish_reason?: string | null }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
  error?: { message?: string };
};

const RETRYABLE_STATUS = new Set([408, 409, 425, 429, 500, 502, 503, 504]);
const FREE: Pricing = { inputPerMillion: 0, outputPerMillion: 0 };

function toWireMessage(message: LlmMessage): Record<string, unknown> {
  switch (message.role) {
    case 'tool':
      return { role: 'tool', tool_call_id: message.toolCallId, content: message.content };
    case 'assistant':
      return {
        role: 'assistant',
        content: message.content,
        ...(message.toolCalls?.length
          ? {
              tool_calls: message.toolCalls.map((call) => ({
                id: call.id,
                type: 'function',
                function: { name: call.name, arguments: call.arguments },
              })),
            }
          : {}),
      };
    default:
      return { role: message.role, content: message.content };
  }
}

export function createOpenAICompatibleProvider(options: OpenAICompatibleOptions): LlmProvider {
  const fetchImpl = options.fetchImpl ?? fetch;
  const endpoint = `${options.baseUrl.replace(/\/$/, '')}/chat/completions`;

  async function* stream(request: LlmRequest): AsyncIterable<LlmChunk> {
    const timeout = AbortSignal.timeout(options.timeoutMs ?? 20_000);
    const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;
    let response: Response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        signal,
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${options.apiKey}`,
          ...options.headers,
        },
        body: JSON.stringify({
          model: options.model,
          messages: request.messages.map(toWireMessage),
          max_tokens: request.maxTokens,
          temperature: request.temperature ?? 0.3,
          stream: true,
          stream_options: { include_usage: true },
          ...(request.tools?.length
            ? {
                tools: request.tools.map((tool) => ({
                  type: 'function',
                  function: {
                    name: tool.name,
                    description: tool.description,
                    parameters: tool.parameters,
                  },
                })),
                tool_choice: 'auto',
              }
            : {}),
        }),
      });
    } catch (error) {
      throw new ProviderError(`Network error: ${String(error)}`, options.name, null, true);
    }

    if (!response.ok || !response.body) {
      const detail = await response.text().catch(() => '');
      throw new ProviderError(
        `HTTP ${response.status}: ${detail.slice(0, 300)}`,
        options.name,
        response.status,
        RETRYABLE_STATUS.has(response.status),
      );
    }

    const pending = new Map<number, ToolCall>();
    for await (const data of readServerSentEvents(response.body)) {
      if (data === '[DONE]') break;
      let chunk: WireChunk;
      try {
        chunk = JSON.parse(data) as WireChunk;
      } catch {
        continue;
      }
      if (chunk.error)
        throw new ProviderError(chunk.error.message ?? 'Stream error', options.name, null, false);

      for (const choice of chunk.choices ?? []) {
        const delta = choice.delta;
        if (delta?.content) yield { type: 'text', text: delta.content };
        for (const call of delta?.tool_calls ?? []) {
          const current = pending.get(call.index) ?? {
            id: call.id ?? `call_${call.index}`,
            name: '',
            arguments: '',
          };
          if (call.id) current.id = call.id;
          if (call.function?.name) current.name += call.function.name;
          if (call.function?.arguments) current.arguments += call.function.arguments;
          pending.set(call.index, current);
        }
      }
      if (chunk.usage) {
        yield {
          type: 'usage',
          inputTokens: chunk.usage.prompt_tokens ?? 0,
          outputTokens: chunk.usage.completion_tokens ?? 0,
        };
      }
    }
    if (pending.size > 0) yield { type: 'tool_calls', calls: [...pending.values()] };
  }

  return { name: options.name, model: options.model, pricing: options.pricing ?? FREE, stream };
}

export function createGroqProvider(
  apiKey: string,
  model = 'openai/gpt-oss-120b',
  baseUrl?: string,
): LlmProvider {
  return createOpenAICompatibleProvider({
    name: 'groq',
    baseUrl: baseUrl ?? 'https://api.groq.com/openai/v1',
    apiKey,
    model,
  });
}

export function createWorkersAiProvider(
  accountId: string,
  apiToken: string,
  model = '@cf/openai/gpt-oss-20b',
  baseUrl?: string,
): LlmProvider {
  return createOpenAICompatibleProvider({
    name: 'workers-ai',
    baseUrl: baseUrl ?? `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1`,
    apiKey: apiToken,
    model,
  });
}
