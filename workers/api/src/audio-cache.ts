export type AudioCache = {
  readonly kind: 'kv' | 'edge' | 'memory';
  get(key: string): Promise<ArrayBuffer | null>;
  put(key: string, audio: ArrayBuffer): Promise<void>;
};

export const AUDIO_CACHE_SECONDS = 90 * 24 * 60 * 60;

export function createMemoryAudioCache(): AudioCache & { readonly size: number } {
  const entries = new Map<string, ArrayBuffer>();
  return {
    kind: 'memory',
    get size() {
      return entries.size;
    },
    get: (key) => Promise.resolve(entries.get(key)?.slice(0) ?? null),
    put: (key, audio) => {
      entries.set(key, audio.slice(0));
      return Promise.resolve();
    },
  };
}
