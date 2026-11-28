import type { LlmProvider } from '@umbral/ai';
import { TurnError, runAvatarTurn } from '@umbral/ai';
import type { ChatEvent } from '@umbral/schema';
import { MAX_CHAT_MESSAGE_LENGTH, chatRequestSchema, localeSchema } from '@umbral/schema';
import type { Context } from 'hono';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { streamSSE } from 'hono/streaming';
import type { AudioCache } from './audio-cache';
import type { RateLimiter } from './rate-limiter';
import { CHAT_RULES, SPEECH_RULES, TENANT_RULES } from './rate-limiter';
import type { SpeechService } from './speech';
import { MAX_AUDIO_BYTES, MAX_TTS_CHARACTERS, isKnownVoice } from './speech';
import type { TourRepository } from './tour-repository';
import type { UsageSink } from './usage';

export type AppDeps = {
  tours: TourRepository;
  createProvider: () => LlmProvider;
  usage: UsageSink;
  limiter: RateLimiter;
  speech: SpeechService;
  allowedOrigins: string[];
  waitUntil?: (promise: Promise<unknown>) => void;
  audioCache?: AudioCache;
};

type ErrorBody = { error: { code: string; message: string } };

const error = (code: string, message: string): ErrorBody => ({ error: { code, message } });

const FORM_OVERHEAD_BYTES = 16_384;

function rateLimited(c: Context, retryAfterSeconds: number): Response {
  c.header('retry-after', String(retryAfterSeconds));
  return c.json(
    error('rate_limited', 'Too many questions in a short time. Wait a moment and ask again.'),
    429,
  );
}

function clientKey(headers: Headers): string {
  return (
    headers.get('cf-connecting-ip') ??
    headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'local'
  );
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function createApp(deps: AppDeps): Hono {
  const api = new Hono();
  const defer = (promise: Promise<unknown>): void => {
    if (deps.waitUntil) deps.waitUntil(promise);
    else void promise;
  };

  api.use(
    '*',
    secureHeaders({
      xFrameOptions: 'DENY',
      referrerPolicy: 'strict-origin-when-cross-origin',
      crossOriginResourcePolicy: 'same-origin',
      contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    }),
  );

  api.use(
    '*',
    cors({
      origin: (origin) =>
        deps.allowedOrigins.includes('*') || deps.allowedOrigins.includes(origin) ? origin : null,
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      allowHeaders: ['content-type', 'authorization'],
      maxAge: 86_400,
    }),
  );

  api.onError((err, c) => {
    console.error(err);
    return c.json(
      error('internal', 'Something went wrong on our side. Try again in a moment.'),
      500,
    );
  });

  api.get('/health', (c) =>
    c.json({
      ok: true,
      data: deps.tours.source,
      speech: deps.speech.provider,
      llm: deps.createProvider().name,
      voiceCache: deps.audioCache?.kind ?? 'none',
    }),
  );

  api.get('/v1/tours/:tenant/:tour', async (c) => {
    const doc = await deps.tours.getPublished(c.req.param('tenant'), c.req.param('tour'));
    if (!doc)
      return c.json(error('not_found', 'This tour does not exist or is not published.'), 404);
    c.header('cache-control', 'public, max-age=30, stale-while-revalidate=300');
    return c.json(doc);
  });

  api.post('/v1/chat', async (c) => {
    const parsed = chatRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json(
        error('invalid_request', parsed.error.issues[0]?.message ?? 'Invalid chat request.'),
        400,
      );
    }
    const request = parsed.data;
    const visitor = deps.limiter.check(clientKey(c.req.raw.headers), CHAT_RULES);
    if (!visitor.allowed) return rateLimited(c, visitor.retryAfterSeconds);
    const doc = await deps.tours.getPublished(request.tenantSlug, request.tourSlug);
    if (!doc)
      return c.json(error('not_found', 'This tour does not exist or is not published.'), 404);
    const tenant = deps.limiter.check(doc.tenant.id, TENANT_RULES);
    if (!tenant.allowed) return rateLimited(c, tenant.retryAfterSeconds);

    return streamSSE(c, async (stream) => {
      let writes = Promise.resolve();
      const send = (event: ChatEvent): void => {
        writes = writes.then(() => stream.writeSSE({ data: JSON.stringify(event) }));
      };
      try {
        const result = await runAvatarTurn({
          provider: deps.createProvider(),
          doc,
          request,
          emit: send,
          signal: c.req.raw.signal,
        });
        defer(
          deps.usage.record({
            tenantId: doc.tenant.id,
            tourId: doc.tour.id,
            kind: 'chat',
            provider: result.usage.provider,
            model: result.usage.model,
            inputUnits: result.usage.inputTokens,
            outputUnits: result.usage.outputTokens,
            latencyMs: result.usage.latencyMs,
            firstTokenMs: result.usage.firstTokenMs,
            costUsd: result.usage.costUsd,
            missingInfo: result.missingInfo,
          }),
        );
      } catch (cause) {
        const code = cause instanceof TurnError ? cause.code : 'internal';
        console.error('chat turn failed', cause);
        send({
          type: 'error',
          code,
          message: 'The guide could not answer right now. Try again in a moment.',
        });
      }
      await writes;
    });
  });

  api.post('/v1/stt', async (c) => {
    const transcribe = deps.speech.transcribe?.bind(deps.speech);
    if (!transcribe)
      return c.json(error('unavailable', 'Server speech recognition is not configured.'), 501);
    const limit = deps.limiter.check(clientKey(c.req.raw.headers), CHAT_RULES);
    if (!limit.allowed)
      return c.json(error('rate_limited', 'Too many requests. Wait a moment.'), 429);
    const declaredSize = Number(c.req.header('content-length') ?? '0');
    if (declaredSize > MAX_AUDIO_BYTES + FORM_OVERHEAD_BYTES)
      return c.json(error('too_large', 'Recordings must be shorter than 30 seconds.'), 413);
    const form = await c.req.formData().catch(() => null);
    const audio = form?.get('audio');
    const locale = localeSchema.safeParse(form?.get('locale'));
    if (!(audio instanceof Blob) || !locale.success)
      return c.json(error('invalid_request', 'Send audio and locale.'), 400);
    if (audio.size > MAX_AUDIO_BYTES)
      return c.json(error('too_large', 'Recordings must be shorter than 30 seconds.'), 413);
    const started = Date.now();
    const text = await transcribe(audio, locale.data);
    return c.json({ text, latencyMs: Date.now() - started });
  });

  api.post('/v1/tts', async (c) => {
    const synthesize = deps.speech.synthesize?.bind(deps.speech);
    if (!synthesize)
      return c.json(error('unavailable', 'Server speech synthesis is not configured.'), 501);
    const body = (await c.req.json().catch(() => null)) as {
      text?: unknown;
      voice?: unknown;
      locale?: unknown;
    } | null;
    const locale = localeSchema.safeParse(body?.locale);
    if (
      typeof body?.text !== 'string' ||
      typeof body.voice !== 'string' ||
      !locale.success ||
      !isKnownVoice(body.voice, locale.data)
    ) {
      return c.json(error('invalid_request', 'Send text, a guide voice and locale.'), 400);
    }
    const text = body.text.slice(0, MAX_TTS_CHARACTERS);
    const cacheKey = `tts:${await sha256(`${body.voice}|${locale.data}|${text}`)}`;
    const cached = await deps.audioCache?.get(cacheKey).catch(() => null);
    if (cached)
      return new Response(cached, {
        headers: {
          'content-type': 'audio/mpeg',
          'cache-control': 'public, max-age=604800',
          'x-cache': 'hit',
        },
      });

    const limit = deps.limiter.check(clientKey(c.req.raw.headers), SPEECH_RULES);
    if (!limit.allowed)
      return c.json(error('rate_limited', 'Too many requests. Wait a moment.'), 429);
    let audio: ArrayBuffer;
    try {
      audio = await synthesize(text, body.voice, locale.data);
    } catch (cause) {
      console.error('speech synthesis failed', cause);
      return c.json(
        error('speech_unavailable', 'The guide voice is not available right now.'),
        503,
      );
    }
    const response = new Response(audio, {
      headers: {
        'content-type': 'audio/mpeg',
        'cache-control': 'public, max-age=604800',
        'x-cache': 'miss',
      },
    });
    if (deps.audioCache)
      defer(
        deps.audioCache.put(cacheKey, audio).catch((cause: unknown) => {
          console.error('voice cache write failed', cause);
        }),
      );
    return response;
  });

  api.notFound((c) => c.json(error('not_found', `No API route for ${c.req.path}.`), 404));

  const app = new Hono();
  app.route('/api', api);
  app.notFound((c) => c.json(error('not_found', `No route for ${c.req.path}.`), 404));
  return app;
}

export const LIMITS = {
  maxQuestionLength: MAX_CHAT_MESSAGE_LENGTH,
  maxAudioBytes: MAX_AUDIO_BYTES,
};
