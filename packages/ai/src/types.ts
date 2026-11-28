export type ToolCall = { id: string; name: string; arguments: string };

export type LlmMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: ToolCall[] }
  | { role: 'tool'; toolCallId: string; name: string; content: string };

export type JsonSchema = {
  type: 'object';
  properties: Record<string, unknown>;
  required?: string[];
  additionalProperties?: boolean;
};

export type ToolDefinition = { name: string; description: string; parameters: JsonSchema };

export type LlmRequest = {
  messages: LlmMessage[];
  tools?: ToolDefinition[];
  maxTokens: number;
  temperature?: number;
  signal?: AbortSignal;
};

export type LlmChunk =
  | { type: 'text'; text: string }
  | { type: 'tool_calls'; calls: ToolCall[] }
  | { type: 'usage'; inputTokens: number; outputTokens: number };

export type Pricing = { inputPerMillion: number; outputPerMillion: number };

export type LlmProvider = {
  readonly name: string;
  readonly model: string;
  readonly pricing: Pricing;
  stream(request: LlmRequest): AsyncIterable<LlmChunk>;
};

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly provider: string,
    readonly status: number | null,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

export function estimateCost(pricing: Pricing, inputTokens: number, outputTokens: number): number {
  return (
    (inputTokens * pricing.inputPerMillion + outputTokens * pricing.outputPerMillion) / 1_000_000
  );
}
