import { describe, expect, it } from 'vitest';
import { createFallbackProvider } from './providers/fallback';
import { createOpenAICompatibleProvider } from './providers/openai-compatible';
import { readServerSentEvents } from './providers/sse';
import type { LlmChunk, LlmProvider } from './types';
import { ProviderError } from './types';

function streamOf(text: string, chunkSize = 7): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  let offset = 0;
  return new ReadableStream({
    pull(controller) {
      if (offset >= bytes.length) {
        controller.close();
        return;
      }
      controller.enqueue(bytes.slice(offset, offset + chunkSize));
      offset += chunkSize;
    },
  });
}

async function collect(iterable: AsyncIterable<LlmChunk>): Promise<LlmChunk[]> {
  const chunks: LlmChunk[] = [];
  for await (const chunk of iterable) chunks.push(chunk);
  return chunks;
}

const request = { messages: [{ role: 'user' as const, content: 'hola' }], maxTokens: 50 };

describe('readServerSentEvents', () => {
  it('reassembles data lines split across network chunks', async () => {
    const events: string[] = [];
    for await (const event of readServerSentEvents(
      streamOf('data: {"a":1}\n\ndata: {"b":2}\r\n\ndata: [DONE]\n'),
    )) {
      events.push(event);
    }
    expect(events).toEqual(['{"a":1}', '{"b":2}', '[DONE]']);
  });
});

describe('createOpenAICompatibleProvider', () => {
  it('streams text, merges tool call fragments and reports usage', async () => {
    const body = [
      { choices: [{ delta: { content: 'Hola ' } }] },
      { choices: [{ delta: { content: 'mundo' } }] },
      {
        choices: [
          {
            delta: {
              tool_calls: [
                { index: 0, id: 'c1', function: { name: 'get_', arguments: '{"ids":' } },
              ],
            },
          },
        ],
      },
      {
        choices: [
          {
            delta: {
              tool_calls: [{ index: 0, function: { name: 'products', arguments: '["a"]}' } }],
            },
          },
        ],
      },
      { choices: [], usage: { prompt_tokens: 12, completion_tokens: 5 } },
    ]
      .map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`)
      .join('');
    let sentBody = '';
    const provider = createOpenAICompatibleProvider({
      name: 'test',
      baseUrl: 'https://llm.test/v1/',
      apiKey: 'secret',
      model: 'm',
      fetchImpl: (input, init) => {
        expect(input instanceof Request ? input.url : input.toString()).toBe(
          'https://llm.test/v1/chat/completions',
        );
        sentBody = typeof init?.body === 'string' ? init.body : '';
        return Promise.resolve(new Response(streamOf(`${body}data: [DONE]\n\n`), { status: 200 }));
      },
    });
    const chunks = await collect(provider.stream(request));
    expect(JSON.parse(sentBody)).toMatchObject({ model: 'm', stream: true, max_tokens: 50 });
    expect(chunks).toEqual([
      { type: 'text', text: 'Hola ' },
      { type: 'text', text: 'mundo' },
      { type: 'usage', inputTokens: 12, outputTokens: 5 },
      {
        type: 'tool_calls',
        calls: [{ id: 'c1', name: 'get_products', arguments: '{"ids":["a"]}' }],
      },
    ]);
  });

  it('marks rate limits as retryable', async () => {
    const provider = createOpenAICompatibleProvider({
      name: 'test',
      baseUrl: 'https://llm.test/v1',
      apiKey: 'k',
      model: 'm',
      fetchImpl: () => Promise.resolve(new Response('slow down', { status: 429 })),
    });
    await expect(collect(provider.stream(request))).rejects.toMatchObject({
      status: 429,
      retryable: true,
    });
  });
});

function fakeProvider(
  name: string,
  behavior: 'ok' | 'retryable' | 'fatal' | 'mid-stream',
): LlmProvider {
  return {
    name,
    model: `${name}-model`,
    pricing: { inputPerMillion: 0, outputPerMillion: 0 },
    async *stream() {
      await Promise.resolve();
      if (behavior === 'retryable') throw new ProviderError('busy', name, 503, true);
      if (behavior === 'fatal') throw new ProviderError('bad request', name, 400, false);
      yield { type: 'text', text: `from ${name}` };
      if (behavior === 'mid-stream') throw new ProviderError('dropped', name, null, true);
    },
  };
}

describe('createFallbackProvider', () => {
  it('moves to the next provider when the first one is unavailable', async () => {
    const chain = createFallbackProvider([
      fakeProvider('groq', 'retryable'),
      fakeProvider('workers-ai', 'ok'),
    ]);
    const chunks = await collect(chain.stream(request));
    expect(chunks).toEqual([{ type: 'text', text: 'from workers-ai' }]);
    expect(chain.name).toBe('workers-ai');
    expect(chain.attempts).toEqual([{ provider: 'groq', error: 'busy' }]);
  });

  it('does not retry errors caused by the request itself', async () => {
    const chain = createFallbackProvider([
      fakeProvider('groq', 'fatal'),
      fakeProvider('workers-ai', 'ok'),
    ]);
    await expect(collect(chain.stream(request))).rejects.toThrow('bad request');
  });

  it('does not switch providers once text has been streamed', async () => {
    const chain = createFallbackProvider([
      fakeProvider('groq', 'mid-stream'),
      fakeProvider('workers-ai', 'ok'),
    ]);
    await expect(collect(chain.stream(request))).rejects.toThrow('dropped');
  });
});
