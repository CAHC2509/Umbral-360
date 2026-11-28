import type { LlmProvider } from '@umbral/ai';
import {
  createFallbackProvider,
  createGroqProvider,
  createLocalCatalogProvider,
  createWorkersAiProvider,
} from '@umbral/ai';
import { createApp } from './app';
import { createEdgeAudioCache, createKvAudioCache } from './worker-audio-cache';
import { createLangfuseUsageSink } from './langfuse';
import type { Env } from './env';
import { RateLimiter } from './rate-limiter';
import type { SpeechService } from './speech';
import { createGroqTranscriber, createWorkersAiSpeech } from './speech';
import { createDemoTourRepository, createSupabaseTourRepository } from './tour-repository';
import { combineUsageSinks, createConsoleUsageSink, createSupabaseUsageSink } from './usage';

const limiter = new RateLimiter();

function gatewayUrl(env: Env, provider: 'groq' | 'workers-ai'): string | undefined {
  if (!env.CF_ACCOUNT_ID || !env.CF_AI_GATEWAY_ID) return undefined;
  const base = `https://gateway.ai.cloudflare.com/v1/${env.CF_ACCOUNT_ID}/${env.CF_AI_GATEWAY_ID}`;
  return provider === 'groq' ? `${base}/groq` : `${base}/workers-ai/v1`;
}

function createProviderChain(env: Env): LlmProvider {
  const chain: LlmProvider[] = [];
  if (env.GROQ_API_KEY)
    chain.push(createGroqProvider(env.GROQ_API_KEY, undefined, gatewayUrl(env, 'groq')));
  if (env.CF_ACCOUNT_ID && env.WORKERS_AI_TOKEN) {
    chain.push(
      createWorkersAiProvider(
        env.CF_ACCOUNT_ID,
        env.WORKERS_AI_TOKEN,
        undefined,
        gatewayUrl(env, 'workers-ai'),
      ),
    );
  }
  chain.push(createLocalCatalogProvider());
  return chain.length === 1
    ? (chain[0] ?? createLocalCatalogProvider())
    : createFallbackProvider(chain);
}

function createSpeech(env: Env): SpeechService {
  const workersAi = env.AI ? createWorkersAiSpeech(env.AI) : null;
  const groq = env.GROQ_API_KEY ? createGroqTranscriber(env.GROQ_API_KEY) : null;
  const transcriber = groq ?? workersAi;
  return {
    provider:
      [
        groq ? 'groq-whisper' : workersAi ? 'workers-ai-whisper' : null,
        workersAi ? 'workers-ai-aura' : null,
      ]
        .filter(Boolean)
        .join('+') || 'none',
    ...(transcriber ? { transcribe: transcriber.transcribe.bind(transcriber) } : {}),
    ...(workersAi ? { synthesize: workersAi.synthesize.bind(workersAi) } : {}),
  };
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) {
      if (env.ASSETS) return env.ASSETS.fetch(request);
      return new Response('Not found', { status: 404 });
    }
    const usage = combineUsageSinks(
      createConsoleUsageSink(),
      ...(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
        ? [createSupabaseUsageSink(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY)]
        : []),
      ...(env.LANGFUSE_PUBLIC_KEY && env.LANGFUSE_SECRET_KEY
        ? [
            createLangfuseUsageSink({
              publicKey: env.LANGFUSE_PUBLIC_KEY,
              secretKey: env.LANGFUSE_SECRET_KEY,
              host: env.LANGFUSE_HOST ?? 'https://cloud.langfuse.com',
            }),
          ]
        : []),
    );
    const app = createApp({
      tours:
        env.SUPABASE_URL && env.SUPABASE_ANON_KEY
          ? createSupabaseTourRepository(env.SUPABASE_URL, env.SUPABASE_ANON_KEY)
          : createDemoTourRepository(),
      createProvider: () => createProviderChain(env),
      usage,
      limiter,
      speech: createSpeech(env),
      allowedOrigins: (env.ALLOWED_ORIGINS ?? url.origin).split(',').map((origin) => origin.trim()),
      waitUntil: (promise) => {
        ctx.waitUntil(promise);
      },
      audioCache: env.TTS_AUDIO
        ? createKvAudioCache(env.TTS_AUDIO)
        : createEdgeAudioCache(caches.default),
    });
    return app.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
