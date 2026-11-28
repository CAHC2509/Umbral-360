import type { Locale } from '@umbral/schema';
import { ApiError, synthesize } from '../../lib/api';
import { toSpokenText } from './spoken-text';
import { pickVoice } from './voice-picker';

export type SpeechMode = 'server' | 'browser' | 'none';

const BROWSER_LANG: Record<Locale, string> = { es: 'es-419', en: 'en-US' };
const VOICES_TIMEOUT_MS = 1500;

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

export class SpeechOutput {
  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private source: AudioBufferSourceNode | null = null;
  private abort: AbortController | null = null;
  private serverAvailable = true;
  private browserSpeaking = false;
  private browserPulse = 0;
  private generation = 0;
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
    return this.source !== null || this.browserSpeaking;
  }

  frequencyData(): Uint8Array | null {
    if (!this.analyser || !this.source) return null;
    this.analyser.getByteFrequencyData(this.spectrum);
    return this.spectrum;
  }

  level(time: number): number {
    if (this.analyser && this.source) {
      this.analyser.getByteTimeDomainData(this.waveform);
      let sum = 0;
      for (const sample of this.waveform) {
        const centered = (sample - 128) / 128;
        sum += centered * centered;
      }
      return Math.min(1, Math.sqrt(sum / this.waveform.length) * 4);
    }
    if (!this.browserSpeaking) return 0;
    const sinceWord = Math.max(0, time - this.browserPulse);
    const energy = Math.exp(-sinceWord / 220);
    return 0.18 + 0.55 * energy * Math.abs(Math.sin(time / 55));
  }

  async speak(written: string, voice: string, locale: Locale): Promise<void> {
    this.stop();
    const text = toSpokenText(written, locale);
    if (this.serverAvailable) {
      try {
        await this.speakWithServer(text, voice, locale);
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        if (error instanceof ApiError && (error.status === 501 || error.status === 404))
          this.serverAvailable = false;
      }
    }
    await this.speakWithBrowser(text, voice, locale);
  }

  stop(): void {
    this.generation += 1;
    this.abort?.abort();
    this.abort = null;
    if (this.source) {
      this.source.onended = null;
      try {
        this.source.stop();
      } catch {
        this.source = null;
      }
      this.source = null;
    }
    if (typeof speechSynthesis !== 'undefined' && this.browserSpeaking) speechSynthesis.cancel();
    this.browserSpeaking = false;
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

  private async speakWithServer(text: string, voice: string, locale: Locale): Promise<void> {
    const context = this.ensureContext();
    if (context.state === 'suspended') await context.resume();
    this.abort = new AbortController();
    const audio = await synthesize(text, voice, locale, this.abort.signal);
    const buffer = await context.decodeAudioData(audio);
    const source = context.createBufferSource();
    source.buffer = buffer;
    if (this.analyser) source.connect(this.analyser);
    this.source = source;
    this.mode = 'server';
    await new Promise<void>((resolve) => {
      source.onended = () => {
        if (this.source === source) this.source = null;
        resolve();
      };
      source.start();
    });
  }

  private async speakWithBrowser(text: string, voiceId: string, locale: Locale): Promise<void> {
    if (typeof speechSynthesis === 'undefined') {
      this.mode = 'none';
      return;
    }
    this.mode = 'browser';
    const generation = this.generation;
    const voice = pickVoice(await browserVoices(), locale, voiceId);
    if (generation !== this.generation) return;
    await new Promise<void>((resolve) => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = voice?.lang ?? BROWSER_LANG[locale];
      if (voice) utterance.voice = voice;
      utterance.rate = 1;
      utterance.onstart = () => {
        this.browserSpeaking = true;
      };
      utterance.onboundary = () => {
        this.browserPulse = performance.now();
      };
      const finish = (): void => {
        this.browserSpeaking = false;
        resolve();
      };
      utterance.onend = finish;
      utterance.onerror = finish;
      this.browserSpeaking = true;
      speechSynthesis.speak(utterance);
    });
  }
}
