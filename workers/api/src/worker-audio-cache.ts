import type { AudioCache } from './audio-cache';
import { AUDIO_CACHE_SECONDS } from './audio-cache';

const EDGE_ORIGIN = 'https://tts.umbral.cache/';

export function createKvAudioCache(namespace: KVNamespace): AudioCache {
  return {
    kind: 'kv',
    get: (key) => namespace.get(key, 'arrayBuffer'),
    put: (key, audio) => namespace.put(key, audio, { expirationTtl: AUDIO_CACHE_SECONDS }),
  };
}

export function createEdgeAudioCache(cache: Cache): AudioCache {
  return {
    kind: 'edge',
    async get(key) {
      const hit = await cache.match(new Request(EDGE_ORIGIN + key));
      return hit ? hit.arrayBuffer() : null;
    },
    put: (key, audio) =>
      cache.put(
        new Request(EDGE_ORIGIN + key),
        new Response(audio, {
          headers: { 'cache-control': `public, max-age=${String(AUDIO_CACHE_SECONDS)}` },
        }),
      ),
  };
}
