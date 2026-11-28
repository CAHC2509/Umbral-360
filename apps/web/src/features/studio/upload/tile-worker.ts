import {
  CUBE_FACES,
  planLevels,
  projectEquirectToFace,
  tilesPerSide,
} from '@umbral/viewer-core/geometry';

export type TileJob = { file: Blob; tileSize: number; maxFace: number };

export type TileWorkerMessage =
  | { type: 'progress'; done: number; total: number }
  | {
      type: 'done';
      levels: number[];
      tileSize: number;
      format: 'webp' | 'jpg';
      files: [string, Blob][];
    }
  | { type: 'error'; message: string };

const MAX_SOURCE_WIDTH = 8192;
const PREVIEW = { width: 2048, height: 1024 };
const THUMB = { width: 480, height: 240 };

const post = (message: TileWorkerMessage): void => {
  (self as unknown as Worker).postMessage(message);
};

async function pickFormat(): Promise<{ format: 'webp' | 'jpg'; mime: string }> {
  const probe = await new OffscreenCanvas(1, 1).convertToBlob({ type: 'image/webp' });
  return probe.type === 'image/webp'
    ? { format: 'webp', mime: 'image/webp' }
    : { format: 'jpg', mime: 'image/jpeg' };
}

function scaled(source: CanvasImageSource, width: number, height: number): OffscreenCanvas {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas is not available in this browser');
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, width, height);
  return canvas;
}

async function buildTiles({ file, tileSize, maxFace }: TileJob): Promise<void> {
  const bitmap = await createImageBitmap(file);
  if (Math.abs(bitmap.width / bitmap.height - 2) > 0.02) {
    throw new Error(
      `The image must be a 2:1 equirectangular panorama (got ${bitmap.width}×${bitmap.height}).`,
    );
  }
  const width = Math.min(bitmap.width, MAX_SOURCE_WIDTH);
  const height = width / 2;
  const source = scaled(bitmap, width, height);
  const sourceContext = source.getContext('2d');
  if (!sourceContext) throw new Error('2D canvas is not available in this browser');
  const pixels = sourceContext.getImageData(0, 0, width, height).data;

  const { format, mime } = await pickFormat();
  const encode = (canvas: OffscreenCanvas): Promise<Blob> =>
    canvas.convertToBlob({ type: mime, quality: 0.82 });
  const levels = planLevels(width, maxFace);
  const topSize = levels.at(-1) ?? 512;
  const total =
    CUBE_FACES.length * levels.reduce((sum, size) => sum + tilesPerSide(size, tileSize) ** 2, 0) +
    2;
  const files: [string, Blob][] = [];
  let done = 0;

  for (const face of CUBE_FACES) {
    const faceCanvas = new OffscreenCanvas(topSize, topSize);
    faceCanvas
      .getContext('2d')
      ?.putImageData(
        new ImageData(
          projectEquirectToFace({ data: pixels, width, height }, face, topSize),
          topSize,
          topSize,
        ),
        0,
        0,
      );
    for (const [level, size] of levels.entries()) {
      const levelCanvas = size === topSize ? faceCanvas : scaled(faceCanvas, size, size);
      const count = tilesPerSide(size, tileSize);
      for (let row = 0; row < count; row++) {
        for (let col = 0; col < count; col++) {
          const tileWidth = Math.min(tileSize, size - col * tileSize);
          const tileHeight = Math.min(tileSize, size - row * tileSize);
          const tile = new OffscreenCanvas(tileWidth, tileHeight);
          tile
            .getContext('2d')
            ?.drawImage(
              levelCanvas,
              col * tileSize,
              row * tileSize,
              tileWidth,
              tileHeight,
              0,
              0,
              tileWidth,
              tileHeight,
            );
          files.push([`${level}/${face}/${row}_${col}.${format}`, await encode(tile)]);
          done++;
          if (done % 8 === 0) post({ type: 'progress', done, total });
        }
      }
    }
  }

  files.push([`preview.${format}`, await encode(scaled(bitmap, PREVIEW.width, PREVIEW.height))]);
  files.push([`thumb.${format}`, await encode(scaled(bitmap, THUMB.width, THUMB.height))]);
  bitmap.close();
  post({ type: 'progress', done: total, total });
  post({ type: 'done', levels, tileSize, format, files });
}

self.onmessage = (event: MessageEvent<TileJob>) => {
  buildTiles(event.data).catch((error: unknown) => {
    post({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  });
};
