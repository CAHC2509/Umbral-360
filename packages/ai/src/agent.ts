import type { ChatEvent, ChatRequest, TourDocument } from '@umbral/schema';
import { CATALOG_TOOLS, executeCatalogTool } from './catalog-tools';
import { admitsMissingInformation, assessInput, findUnverifiedFigures, refusal } from './guard';
import { buildSystemPrompt } from './prompt';
import type { LlmMessage, LlmProvider, ToolCall } from './types';
import { estimateCost } from './types';

export const MAX_TOOL_ROUNDS = 3;
export const MAX_OUTPUT_TOKENS = 400;

export type TurnResult = {
  text: string;
  missingInfo: boolean;
  sources: string[];
  toolsUsed: string[];
  unverifiedFigures: string[];
  blocked: boolean;
  usage: Extract<ChatEvent, { type: 'done' }>['usage'];
};

export type TurnOptions = {
  provider: LlmProvider;
  doc: TourDocument;
  request: ChatRequest;
  emit?: (event: ChatEvent) => void;
  signal?: AbortSignal;
  now?: () => number;
};

export class TurnError extends Error {
  constructor(
    readonly code: 'avatar_not_found' | 'scene_not_found' | 'provider_failed',
    message: string,
  ) {
    super(message);
    this.name = 'TurnError';
  }
}

export async function runAvatarTurn(options: TurnOptions): Promise<TurnResult> {
  const { provider, doc, request } = options;
  const emit = options.emit ?? (() => undefined);
  const now = options.now ?? (() => performance.now());
  const started = now();

  const avatar = doc.avatars.find((candidate) => candidate.id === request.avatarId);
  if (!avatar) throw new TurnError('avatar_not_found', `Unknown avatar ${request.avatarId}`);
  if (!doc.tour.scenes.some((scene) => scene.id === request.sceneId)) {
    throw new TurnError('scene_not_found', `Unknown scene ${request.sceneId}`);
  }

  const question = request.messages.at(-1)?.content ?? '';
  const assessment = assessInput(question);
  if (!assessment.allowed) {
    const text = refusal(doc.tenant.name, request.locale);
    emit({ type: 'text', text });
    const usage = {
      provider: 'guard',
      model: 'rules',
      inputTokens: 0,
      outputTokens: 0,
      latencyMs: now() - started,
      firstTokenMs: now() - started,
      costUsd: 0,
    };
    emit({ type: 'done', usage, missingInfo: false, sources: [] });
    return {
      text,
      missingInfo: false,
      sources: [],
      toolsUsed: [],
      unverifiedFigures: [],
      blocked: true,
      usage,
    };
  }

  const messages: LlmMessage[] = [
    {
      role: 'system',
      content: buildSystemPrompt({
        doc,
        avatar,
        locale: request.locale,
        sceneId: request.sceneId,
        selectedProductIds: request.selectedProductIds,
        lookingAt: request.lookingAt,
      }),
    },
    ...request.messages.map((message): LlmMessage => ({
      role: message.role,
      content: message.content,
    })),
  ];

  let text = '';
  let inputTokens = 0;
  let outputTokens = 0;
  let firstTokenMs: number | null = null;
  const sources = new Set<string>();
  const missing = new Set<string>();
  const toolsUsed: string[] = [];
  const evidence: string[] = [];

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    let roundText = '';
    let calls: ToolCall[] = [];
    const allowTools = round < MAX_TOOL_ROUNDS;
    try {
      for await (const chunk of provider.stream({
        messages,
        ...(allowTools ? { tools: CATALOG_TOOLS } : {}),
        maxTokens: MAX_OUTPUT_TOKENS,
        temperature: 0.3,
        ...(options.signal ? { signal: options.signal } : {}),
      })) {
        if (chunk.type === 'text') {
          firstTokenMs ??= now() - started;
          roundText += chunk.text;
          emit({ type: 'text', text: chunk.text });
        } else if (chunk.type === 'tool_calls') {
          calls = chunk.calls;
        } else {
          inputTokens += chunk.inputTokens;
          outputTokens += chunk.outputTokens;
        }
      }
    } catch (error) {
      throw new TurnError(
        'provider_failed',
        error instanceof Error ? error.message : String(error),
      );
    }

    text += roundText;
    if (calls.length === 0 || !allowTools) break;

    messages.push({ role: 'assistant', content: roundText, toolCalls: calls });
    for (const call of calls) {
      emit({ type: 'tool', name: call.name });
      toolsUsed.push(call.name);
      const result = executeCatalogTool(call.name, call.arguments, {
        doc,
        locale: request.locale,
        sceneId: request.sceneId,
      });
      result.sources.forEach((source) => sources.add(source));
      if (call.name === 'flag_missing_information')
        result.missing.forEach((topic) => missing.add(topic));
      if (result.navigateTo) emit({ type: 'navigate', sceneId: result.navigateTo });
      const content = JSON.stringify(result.content);
      evidence.push(content);
      messages.push({ role: 'tool', toolCallId: call.id, name: call.name, content });
    }
  }

  const usage = {
    provider: provider.name,
    model: provider.model,
    inputTokens,
    outputTokens,
    latencyMs: Math.round(now() - started),
    firstTokenMs: Math.round(firstTokenMs ?? now() - started),
    costUsd: estimateCost(provider.pricing, inputTokens, outputTokens),
  };
  const result: TurnResult = {
    text: text.trim(),
    missingInfo: missing.size > 0 || admitsMissingInformation(text),
    sources: [...sources],
    toolsUsed,
    unverifiedFigures: findUnverifiedFigures(text, evidence.join(' ')),
    blocked: false,
    usage,
  };
  emit({ type: 'done', usage, missingInfo: result.missingInfo, sources: result.sources });
  return result;
}
