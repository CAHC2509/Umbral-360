import { createLocalCatalogProvider } from '@umbral/ai';
import type { ChatEvent } from '@umbral/schema';
import { chatEventSchema, tourDocumentSchema } from '@umbral/schema';
import { describe, expect, it } from 'vitest';
import { createApp } from './app';
import type { AppDeps } from './app';
import { createMemoryAudioCache } from './audio-cache';
import { RateLimiter } from './rate-limiter';
import { createDemoTourRepository } from './tour-repository';
import { createMemoryUsageSink } from './usage';

function setup(overrides: Partial<AppDeps> = {}) {
  const usage = createMemoryUsageSink();
  const app = createApp({
    tours: createDemoTourRepository(),
    createProvider: createLocalCatalogProvider,
    usage,
    limiter: new RateLimiter(),
    speech: { provider: 'none' },
    allowedOrigins: ['https://umbral.test'],
    ...overrides,
  });
  return { app, usage };
}

const chatBody = {
  tenantSlug: 'casa-lumen',
  tourSlug: 'showroom',
  version: 1,
  sceneId: 'main-room',
  avatarId: 'cl-valeria',
  locale: 'es',
  selectedProductIds: ['cl-sofa-lino', 'cl-butaca-velvet'],
  messages: [{ role: 'user', content: '¿Cuál es la diferencia entre estos dos?' }],
};

function parseEvents(body: string): ChatEvent[] {
  return body
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => chatEventSchema.parse(JSON.parse(line.slice(5).trim())));
}

function postChat(app: ReturnType<typeof setup>['app'], body: unknown, ip = '203.0.113.7') {
  return app.request('/api/v1/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
    body: JSON.stringify(body),
  });
}

describe('API', () => {
  it('reports health and the active backends', async () => {
    const { app } = setup();
    const response = await app.request('/api/health');
    expect(await response.json()).toEqual({
      ok: true,
      data: 'demo',
      speech: 'none',
      llm: 'local',
      voiceCache: 'none',
    });
  });

  it('serves published tour documents with a short cache', async () => {
    const { app } = setup();
    const response = await app.request('/api/v1/tours/museo-arcilla/galleries');
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('max-age=30');
    expect(tourDocumentSchema.safeParse(await response.json()).success).toBe(true);
  });

  it('returns 404 for unknown tours', async () => {
    const { app } = setup();
    const response = await app.request('/api/v1/tours/casa-lumen/nope');
    expect(response.status).toBe(404);
  });

  it('streams a grounded answer and records usage', async () => {
    const { app, usage } = setup();
    const response = await postChat(app, chatBody);
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    const events = parseEvents(await response.text());
    expect(events.filter((event) => event.type === 'tool').map((event) => event.name)).toContain(
      'compare_products',
    );
    const text = events.flatMap((event) => (event.type === 'text' ? [event.text] : [])).join('');
    expect(text).toContain('Velvet');
    const done = events.at(-1);
    expect(done?.type).toBe('done');
    expect(usage.events[0]).toMatchObject({
      tenantId: 'tenant-casa-lumen',
      kind: 'chat',
      provider: 'local',
    });
  });

  it('rejects malformed questions before calling any model', async () => {
    const { app, usage } = setup();
    const response = await postChat(app, {
      ...chatBody,
      messages: [{ role: 'user', content: 'x'.repeat(700) }],
    });
    expect(response.status).toBe(400);
    expect(usage.events).toHaveLength(0);
  });

  it('rate limits a visitor who floods the guide', async () => {
    const { app } = setup();
    const statuses: number[] = [];
    for (let index = 0; index < 14; index++)
      statuses.push((await postChat(app, chatBody, '198.51.100.1')).status);
    expect(statuses.slice(0, 12).every((status) => status === 200)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
    expect((await postChat(app, chatBody, '198.51.100.2')).status).toBe(200);
  });

  it('turns provider failures into an error event instead of a broken stream', async () => {
    const { app } = setup({
      createProvider: () => ({
        name: 'broken',
        model: 'x',
        pricing: { inputPerMillion: 0, outputPerMillion: 0 },
        stream: async function* () {
          await Promise.resolve();
          yield* [];
          throw new Error('upstream down');
        },
      }),
    });
    const events = parseEvents(await (await postChat(app, chatBody)).text());
    expect(events.at(-1)).toMatchObject({ type: 'error', code: 'provider_failed' });
  });

  it('explains when server speech is not configured', async () => {
    const { app } = setup();
    const response = await app.request('/api/v1/tts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'Hola', voice: 'aura-2-celeste-es', locale: 'es' }),
    });
    expect(response.status).toBe(501);
  });

  it('only allows configured origins', async () => {
    const { app } = setup();
    const allowed = await app.request('/api/health', {
      headers: { origin: 'https://umbral.test' },
    });
    const blocked = await app.request('/api/health', { headers: { origin: 'https://evil.test' } });
    expect(allowed.headers.get('access-control-allow-origin')).toBe('https://umbral.test');
    expect(blocked.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('sends security headers on every API response', async () => {
    const { app } = setup();
    const response = await app.request('/api/health');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('x-frame-options')).toBe('DENY');
    expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  });

  it('refuses an oversized recording before reading it', async () => {
    let read = false;
    const { app } = setup({
      speech: {
        provider: 'test',
        transcribe: () => {
          read = true;
          return Promise.resolve('hola');
        },
      },
    });
    const response = await app.request('/api/v1/stt', {
      method: 'POST',
      headers: { 'content-length': String(50_000_000), 'content-type': 'multipart/form-data' },
      body: 'x',
    });
    expect(response.status).toBe(413);
    expect(read).toBe(false);
  });

  it('only synthesizes the guide voices it knows', async () => {
    let calls = 0;
    const { app } = setup({
      speech: {
        provider: 'test',
        synthesize: () => {
          calls += 1;
          return Promise.resolve(new ArrayBuffer(4));
        },
      },
    });
    const ask = (voice: string, locale: string): Promise<Response> =>
      Promise.resolve(
        app.request('/api/v1/tts', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text: 'Hola', voice, locale }),
        }),
      );
    expect((await ask('aura-2-celeste-es', 'es')).status).toBe(200);
    expect((await ask('aura-2-celeste-es', 'en')).status).toBe(400);
    expect((await ask('../../admin', 'es')).status).toBe(400);
    expect(calls).toBe(1);
  });

  it('serves a sentence it already voiced from the cache without spending quota', async () => {
    let calls = 0;
    const audioCache = createMemoryAudioCache();
    const pending: Promise<unknown>[] = [];
    const { app } = setup({
      audioCache,
      waitUntil: (promise) => {
        pending.push(promise);
      },
      limiter: new RateLimiter(),
      speech: {
        provider: 'test',
        synthesize: () => {
          calls += 1;
          return Promise.resolve(new Uint8Array([1, 2, 3]).buffer);
        },
      },
    });
    const ask = (): Promise<Response> =>
      Promise.resolve(
        app.request('/api/v1/tts', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text: 'Bienvenida.', voice: 'aura-2-celeste-es', locale: 'es' }),
        }),
      );
    const first = await ask();
    await Promise.all(pending);
    const second = await ask();
    expect(first.headers.get('x-cache')).toBe('miss');
    expect(second.headers.get('x-cache')).toBe('hit');
    expect([...new Uint8Array(await second.arrayBuffer())]).toEqual([1, 2, 3]);
    expect(calls).toBe(1);
    expect(audioCache.size).toBe(1);
  });

  it('reports an unavailable voice instead of a server error when synthesis fails', async () => {
    const { app } = setup({
      speech: {
        provider: 'test',
        synthesize: () => Promise.reject(new Error('4006: daily free allocation used up')),
      },
    });
    const response = await app.request('/api/v1/tts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'Hola', voice: 'aura-2-celeste-es', locale: 'es' }),
    });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: { code: 'speech_unavailable' } });
  });

  it('gives speech its own budget so sentence-by-sentence answers keep their voice', async () => {
    const { app } = setup({
      speech: { provider: 'test', synthesize: () => Promise.resolve(new ArrayBuffer(4)) },
    });
    const ip = '192.0.2.44';
    for (let index = 0; index < 13; index++) await postChat(app, chatBody, ip);
    expect((await postChat(app, chatBody, ip)).status).toBe(429);
    for (let index = 0; index < 20; index++) {
      const response = await app.request('/api/v1/tts', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
        body: JSON.stringify({
          text: `Frase ${String(index)}.`,
          voice: 'aura-2-celeste-es',
          locale: 'es',
        }),
      });
      expect(response.status).toBe(200);
    }
  });

  it('does not let invented client names fill the per-client limiter', async () => {
    const limiter = new RateLimiter();
    const { app } = setup({ limiter });
    for (let index = 0; index < 20; index++) {
      await postChat(
        app,
        { ...chatBody, tenantSlug: `fake-${String(index)}` },
        `198.51.100.${String(index)}`,
      );
    }
    expect(limiter.trackedKeys).toBe(20 * 2);
  });
});
