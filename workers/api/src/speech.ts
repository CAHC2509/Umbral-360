import type { Locale } from '@umbral/schema';

export type SpeechService = {
  readonly provider: string;
  transcribe?(audio: Blob, locale: Locale): Promise<string>;
  synthesize?(text: string, voice: string, locale: Locale): Promise<ArrayBuffer>;
};

export type AiBinding = { run: (...args: never[]) => Promise<unknown> };

export const MAX_AUDIO_BYTES = 2_000_000;
export const MAX_TTS_CHARACTERS = 600;
const GUIDE_VOICE = /^aura-2-[a-z]{2,20}-(es|en)$/;

export function isKnownVoice(voice: string, locale: Locale): boolean {
  const match = GUIDE_VOICE.exec(voice);
  return match?.[1] === locale;
}

export function createGroqTranscriber(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): Required<Pick<SpeechService, 'transcribe'>> {
  return {
    async transcribe(audio, locale) {
      const form = new FormData();
      form.set('file', audio, 'question.webm');
      form.set('model', 'whisper-large-v3-turbo');
      form.set('language', locale);
      form.set('response_format', 'json');
      const response = await fetchImpl('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}` },
        body: form,
      });
      if (!response.ok) throw new Error(`Groq transcription failed with ${response.status}`);
      const body: unknown = await response.json();
      return typeof body === 'object' &&
        body !== null &&
        'text' in body &&
        typeof body.text === 'string'
        ? body.text.trim()
        : '';
    },
  };
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

export function createWorkersAiSpeech(
  ai: AiBinding,
): Required<Pick<SpeechService, 'transcribe' | 'synthesize'>> {
  const run = ai.run.bind(ai) as (
    model: string,
    input: Record<string, unknown>,
  ) => Promise<unknown>;
  return {
    async transcribe(audio, locale) {
      const bytes = new Uint8Array(await audio.arrayBuffer());
      const result = (await run('@cf/openai/whisper-large-v3-turbo', {
        audio: toBase64(bytes),
        language: locale,
      })) as {
        text?: string;
      };
      return (result.text ?? '').trim();
    },
    async synthesize(text, voice, locale) {
      const model = locale === 'es' ? '@cf/deepgram/aura-2-es' : '@cf/deepgram/aura-2-en';
      const speaker = voice.replace(/^aura-2-/, '').replace(/-(es|en)$/, '');
      const result = await run(model, { text, speaker, encoding: 'mp3' });
      if (result instanceof ReadableStream) return new Response(result).arrayBuffer();
      if (result instanceof ArrayBuffer) return result;
      if (result instanceof Uint8Array) return result.slice().buffer;
      throw new Error('Unexpected TTS response from Workers AI');
    },
  };
}
