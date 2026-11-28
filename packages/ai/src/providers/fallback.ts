import type { LlmChunk, LlmProvider, LlmRequest } from '../types';
import { ProviderError } from '../types';

export type FallbackAttempt = { provider: string; error: string };

export type FallbackProvider = LlmProvider & {
  readonly attempts: FallbackAttempt[];
  readonly active: string;
};

export function createFallbackProvider(providers: LlmProvider[]): FallbackProvider {
  if (providers.length === 0) throw new Error('A fallback chain needs at least one provider');
  const attempts: FallbackAttempt[] = [];
  let active = providers[0]?.name ?? '';

  async function* stream(request: LlmRequest): AsyncIterable<LlmChunk> {
    attempts.length = 0;
    for (const [index, provider] of providers.entries()) {
      const isLast = index === providers.length - 1;
      let started = false;
      try {
        active = provider.name;
        for await (const chunk of provider.stream(request)) {
          started = true;
          yield chunk;
        }
        return;
      } catch (error) {
        if (request.signal?.aborted) throw error;
        const retryable = !(error instanceof ProviderError) || error.retryable;
        attempts.push({
          provider: provider.name,
          error: error instanceof Error ? error.message : String(error),
        });
        if (started || isLast || !retryable) throw error;
      }
    }
  }

  return {
    get name() {
      return active;
    },
    get model() {
      return providers.find((provider) => provider.name === active)?.model ?? '';
    },
    get pricing() {
      return (
        providers.find((provider) => provider.name === active)?.pricing ?? {
          inputPerMillion: 0,
          outputPerMillion: 0,
        }
      );
    },
    get attempts() {
      return attempts;
    },
    get active() {
      return active;
    },
    stream,
  };
}
