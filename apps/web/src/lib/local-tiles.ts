import type { TextureSource } from '@umbral/viewer-core';
import { loadImageBitmapTexture } from '@umbral/viewer-core';
import type { UseStore } from 'idb-keyval';
import { createStore, delMany, get, keys, setMany } from 'idb-keyval';

export const LOCAL_TILE_PREFIX = 'local-tiles/';

let tileStore: UseStore | null = null;

function store(): UseStore {
  tileStore ??= createStore('umbral-tiles', 'tiles');
  return tileStore;
}

export async function saveLocalTiles(folder: string, files: Map<string, Blob>): Promise<string> {
  const baseUrl = `${LOCAL_TILE_PREFIX}${folder}`;
  await setMany(
    [...files.entries()].map(([path, blob]) => [`${baseUrl}/${path}`, blob]),
    store(),
  );
  return baseUrl;
}

export function readLocalTile(url: string): Promise<Blob | undefined> {
  return get<Blob>(url, store());
}

export async function clearLocalTiles(): Promise<void> {
  const all = await keys(store());
  await delMany(all, store());
}

export const hybridTextureSource: TextureSource = async (url, signal, flipY) => {
  if (!url.startsWith(LOCAL_TILE_PREFIX)) return loadImageBitmapTexture(url, signal, flipY);
  const blob = await readLocalTile(url);
  if (!blob) throw new Error(`Local tile not found: ${url}`);
  const objectUrl = URL.createObjectURL(blob);
  try {
    return await loadImageBitmapTexture(objectUrl, signal, flipY);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
};

export async function localTileObjectUrl(url: string): Promise<string | null> {
  if (!url.startsWith(LOCAL_TILE_PREFIX)) return url;
  const blob = await readLocalTile(url);
  return blob ? URL.createObjectURL(blob) : null;
}
