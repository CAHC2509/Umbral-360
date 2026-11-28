import type { LlmProvider } from '@umbral/ai';
import { createFallbackProvider, createGroqProvider, createLocalCatalogProvider } from '@umbral/ai';
import { createApp } from '@umbral/api/app';
import { RateLimiter } from '@umbral/api/rate-limiter';
import { createGroqTranscriber } from '@umbral/api/speech';
import { createDemoTourRepository } from '@umbral/api/tour-repository';
import { createConsoleUsageSink } from '@umbral/api/usage';

const groqKey = process.env.GROQ_API_KEY;

function createProvider(): LlmProvider {
  const local = createLocalCatalogProvider();
  return groqKey ? createFallbackProvider([createGroqProvider(groqKey), local]) : local;
}

const transcriber = groqKey ? createGroqTranscriber(groqKey) : null;

const app = createApp({
  tours: createDemoTourRepository(),
  createProvider,
  usage: createConsoleUsageSink(),
  limiter: new RateLimiter(),
  speech: {
    provider: transcriber ? 'groq-whisper' : 'none',
    ...(transcriber ? { transcribe: transcriber.transcribe.bind(transcriber) } : {}),
  },
  allowedOrigins: ['*'],
});

export function handle(request: Request): Promise<Response> {
  return Promise.resolve(app.fetch(request));
}
