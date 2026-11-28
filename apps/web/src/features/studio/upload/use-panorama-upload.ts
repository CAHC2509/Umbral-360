import type { TiledPanorama } from '@umbral/schema';
import { useCallback, useState } from 'react';
import type { TileWorkerMessage } from './tile-worker';

export const MAX_UPLOAD_BYTES = 60 * 1024 * 1024;
const BROWSER_MAX_FACE = 2048;
const TILE_SIZE = 512;

export type UploadState =
  | { status: 'idle' }
  | { status: 'working'; progress: number }
  | { status: 'error'; message: string };

export type TileSaver = (folder: string, files: Map<string, Blob>) => Promise<string>;

export function usePanoramaUpload(saveTiles: TileSaver): {
  state: UploadState;
  upload: (file: File, folder: string) => Promise<TiledPanorama | null>;
} {
  const [state, setState] = useState<UploadState>({ status: 'idle' });

  const upload = useCallback(
    async (file: File, folder: string): Promise<TiledPanorama | null> => {
      if (!file.type.startsWith('image/')) {
        setState({ status: 'error', message: 'not-image' });
        return null;
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        setState({ status: 'error', message: 'too-large' });
        return null;
      }
      setState({ status: 'working', progress: 0 });
      const worker = new Worker(new URL('./tile-worker.ts', import.meta.url), { type: 'module' });
      try {
        const result = await new Promise<Extract<TileWorkerMessage, { type: 'done' }>>(
          (resolve, reject) => {
            worker.onmessage = (event: MessageEvent<TileWorkerMessage>) => {
              const message = event.data;
              if (message.type === 'progress')
                setState({ status: 'working', progress: message.done / message.total });
              if (message.type === 'done') resolve(message);
              if (message.type === 'error') reject(new Error(message.message));
            };
            worker.onerror = (event) => {
              reject(new Error(event.message));
            };
            worker.postMessage({ file, tileSize: TILE_SIZE, maxFace: BROWSER_MAX_FACE });
          },
        );
        const baseUrl = await saveTiles(folder, new Map(result.files));
        setState({ status: 'idle' });
        return {
          type: 'tiles',
          baseUrl,
          tileSize: result.tileSize,
          levels: result.levels,
          previewUrl: `${baseUrl}/preview.${result.format}`,
          format: result.format,
        };
      } catch (error) {
        setState({
          status: 'error',
          message: error instanceof Error ? error.message : String(error),
        });
        return null;
      } finally {
        worker.terminate();
      }
    },
    [saveTiles],
  );

  return { state, upload };
}
