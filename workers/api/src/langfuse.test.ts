import { describe, expect, it } from 'vitest';
import { createLangfuseUsageSink } from './langfuse';

describe('createLangfuseUsageSink', () => {
  it('sends a trace and a generation without conversation text', async () => {
    let request: { url: string; headers: Headers; body: unknown } | null = null;
    const sink = createLangfuseUsageSink(
      { publicKey: 'pk', secretKey: 'sk', host: 'https://langfuse.test/' },
      (input, init) => {
        request = {
          url: input instanceof Request ? input.url : input.toString(),
          headers: new Headers(init?.headers),
          body: JSON.parse(typeof init?.body === 'string' ? init.body : '{}'),
        };
        return Promise.resolve(new Response(null, { status: 207 }));
      },
    );
    await sink.record({
      tenantId: 'tenant-casa-lumen',
      tourId: 'tour-1',
      kind: 'chat',
      provider: 'groq',
      model: 'openai/gpt-oss-120b',
      inputUnits: 1200,
      outputUnits: 80,
      latencyMs: 900,
      firstTokenMs: 350,
      costUsd: 0,
      missingInfo: true,
    });
    const sent = request as unknown as {
      url: string;
      headers: Headers;
      body: { batch: { type: string; body: Record<string, unknown> }[] };
    };
    expect(sent.url).toBe('https://langfuse.test/api/public/ingestion');
    expect(sent.headers.get('authorization')).toBe(`Basic ${btoa('pk:sk')}`);
    expect(sent.body.batch.map((item) => item.type)).toEqual(['trace-create', 'generation-create']);
    expect(sent.body.batch[1]?.body).toMatchObject({
      model: 'openai/gpt-oss-120b',
      usage: { input: 1200, output: 80, unit: 'TOKENS' },
    });
    expect(JSON.stringify(sent.body)).not.toMatch(/question|answer|content/i);
  });
});
