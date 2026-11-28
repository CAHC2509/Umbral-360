import type { Locale } from '@umbral/schema';
import { ApiError, synthesize } from '../../lib/api';
import { SentenceBuffer } from './sentence-buffer';
import { toSpokenText } from './spoken-text';
import { pickVoice } from './voice-picker';

export type SpeechMode = 'server' | 'browser' | 'none';

export type SpeechStream = {
  push(text: string): void;
  end(): Promise<void>;
};

export type SpeechStreamOptions = { onStart?: () => void };

type Prepared = { kind: 'audio'; buffer: AudioBuffer } | { kind: 'browser'; text: string } | null;

const BROWSER_LANG: Record<Locale, string> = { es: 'es-419', en: 'en-US' };
const VOICES_TIMEOUT_MS = 1500;
const MAX_PARALLEL_SYNTHESIS = 2;
const SERVER_RETRY_MS = 10 * 60_000;

function browserVoices(): Promise<SpeechSynthesisVoice[]> {
  const ready = speechSynthesis.getVoices();
  if (ready.length > 0) return Promise.resolve(ready);
  return new Promise((resolve) => {
    const finish = (): void => {
      speechSynthesis.removeEventListener('voiceschanged', finish);
      clearTimeout(timer);
      resolve(speechSynthesis.getVoices());
    };
    const timer = setTimeout(finish, VOICES_TIMEOUT_MS);
    speechSynthesis.addEventListener('voiceschanged', finish);
  });
}

class Slots {
  private free: number;
  private readonly waiting: (() => void)[] = [];

  constructor(size: number) {
    this.free = size;
  }

  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.free > 0) this.free -= 1;
    else
      await new Promise<void>((resolve) => {
        this.waiting.push(resolve);
      });
    try {
      return await work();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.free += 1;
    }
  }
}

export class SpeechOutput {
  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private readonly sources = new Set<AudioBufferSourceNode>();
  private abort: AbortController | null = null;
  private serverAvailable = true;
  private serverPausedUntil = 0;
  private browserUtterances = 0;
  private browserPulse = 0;
  private generation = 0;
  private nextStart = 0;
  private readonly spectrum = new Uint8Array(256);
  private readonly waveform = new Uint8Array(512);
  mode: SpeechMode = 'none';

  setServerVoice(available: boolean): void {
    this.serverAvailable = available;
  }

  get sampleRate(): number {
    return this.context?.sampleRate ?? 48_000;
  }

  get speaking(): boolean {
    return this.sources.size > 0 || this.browserUtterances > 0;
  }

  frequencyData(): Uint8Array | null {
    if (!this.analyser || this.sources.size === 0) return null;
    this.analyser.getByteFrequencyData(this.spectrum);
    return this.spectrum;
  }

  level(time: number): number {
    if (this.analyser && this.sources.size > 0) {
      this.analyser.getByteTimeDomainData(this.waveform);
      let sum = 0;
      for (const sample of this.waveform) {
        const centered = (sample - 128) / 128;
        sum += centered * centered;
      }
      return Math.min(1, Math.sqrt(sum / this.waveform.length) * 4);
    }
    if (this.browserUtterances === 0) return 0;
    const sinceWord = Math.max(0, time - this.browserPulse);
    const energy = Math.exp(-sinceWord / 220);
    return 0.18 + 0.55 * energy * Math.abs(Math.sin(time / 55));
  }

  speak(written: string, voice: string, locale: Locale): Promise<void> {
    const stream = this.stream(voice, locale);
    stream.push(written);
    return stream.end();
  }

  stream(voice: string, locale: Locale, options: SpeechStreamOptions = {}): SpeechStream {
    this.stop();
    const generation = this.generation;
    const abort = new AbortController();
    this.abort = abort;
    const sentences = new SentenceBuffer();
    const slots = new Slots(MAX_PARALLEL_SYNTHESIS);
    const finished: Promise<void>[] = [];
    let browserVoice: Promise<SpeechSynthesisVoice | null> | null = null;
    let started = false;
    let order: Promise<void> = Promise.resolve();
    const live = (): boolean => generation === this.generation;

    const markStarted = (): void => {
      if (started || !live()) return;
      started = true;
      options.onStart?.();
    };

    const enqueue = (sentence: string): void => {
      const spoken = toSpokenText(sentence, locale).trim();
      if (!spoken) return;
      const prepared = this.prepare(spoken, voice, locale, abort.signal, slots);
      order = order.then(async () => {
        const ready = await prepared;
        if (!ready || !live()) return;
        if (ready.kind === 'audio') {
          finished.push(this.schedule(ready.buffer));
          markStarted();
          return;
        }
        await Promise.all(finished);
        if (!live()) return;
        browserVoice ??= this.browserVoice(voice, locale);
        const chosen = await browserVoice;
        if (!live()) return;
        finished.push(this.speakWithBrowser(ready.text, chosen, locale));
        markStarted();
      });
    };

    return {
      push: (text) => {
        if (!live()) return;
        for (const sentence of sentences.push(text)) enqueue(sentence);
      },
      end: async () => {
        const rest = sentences.flush();
        if (rest && live()) enqueue(rest);
        await order;
        await Promise.all(finished);
      },
    };
  }

  stop(): void {
    this.generation += 1;
    this.abort?.abort();
    this.abort = null;
    for (const source of this.sources) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        source.disconnect();
      }
    }
    this.sources.clear();
    this.nextStart = 0;
    if (typeof speechSynthesis !== 'undefined' && this.browserUtterances > 0)
      speechSynthesis.cancel();
    this.browserUtterances = 0;
  }

  dispose(): void {
    this.stop();
    void this.context?.close();
    this.context = null;
    this.analyser = null;
  }

  private ensureContext(): AudioContext {
    if (!this.context) {
      this.context = new AudioContext();
      this.analyser = this.context.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.6;
      this.analyser.connect(this.context.destination);
    }
    return this.context;
  }

  private async prepare(
    text: string,
    voice: string,
    locale: Locale,
    signal: AbortSignal,
    slots: Slots,
  ): Promise<Prepared> {
    if (!this.serverReady()) return { kind: 'browser', text };
    try {
      const context = this.ensureContext();
      const audio = await slots.run(() =>
        this.serverReady() ? synthesize(text, voice, locale, signal) : Promise.resolve(null),
      );
      if (!audio) return { kind: 'browser', text };
      if (context.state === 'suspended') await context.resume();
      return { kind: 'audio', buffer: await context.decodeAudioData(audio) };
    } catch (error) {
      if (signal.aborted) return null;
      if (error instanceof ApiError && (error.status === 501 || error.status === 404))
        this.serverAvailable = false;
      else this.serverPausedUntil = Date.now() + SERVER_RETRY_MS;
      return { kind: 'browser', text };
    }
  }

  private serverReady(): boolean {
    return this.serverAvailable && Date.now() >= this.serverPausedUntil;
  }

  private schedule(buffer: AudioBuffer): Promise<void> {
    const context = this.ensureContext();
    const source = context.createBufferSource();
    source.buffer = buffer;
    if (this.analyser) source.connect(this.analyser);
    const startAt = Math.max(context.currentTime, this.nextStart);
    this.nextStart = startAt + buffer.duration;
    this.sources.add(source);
    this.mode = 'server';
    return new Promise<void>((resolve) => {
      source.onended = () => {
        this.sources.delete(source);
        resolve();
      };
      source.start(startAt);
    });
  }

  private async browserVoice(
    voiceId: string,
    locale: Locale,
  ): Promise<SpeechSynthesisVoice | null> {
    if (typeof speechSynthesis === 'undefined') return null;
    return pickVoice(await browserVoices(), locale, voiceId) ?? null;
  }

  private speakWithBrowser(
    text: string,
    voice: SpeechSynthesisVoice | null,
    locale: Locale,
  ): Promise<void> {
    if (typeof speechSynthesis === 'undefined') {
      this.mode = 'none';
      return Promise.resolve();
    }
    this.mode = 'browser';
    return new Promise<void>((resolve) => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = voice?.lang ?? BROWSER_LANG[locale];
      if (voice) utterance.voice = voice;
      utterance.rate = 1;
      utterance.onboundary = () => {
        this.browserPulse = performance.now();
      };
      const finish = (): void => {
        this.browserUtterances = Math.max(0, this.browserUtterances - 1);
        resolve();
      };
      utterance.onend = finish;
      utterance.onerror = finish;
      this.browserUtterances += 1;
      speechSynthesis.speak(utterance);
    });
  }
}
