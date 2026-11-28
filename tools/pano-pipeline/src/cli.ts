import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import {
  CUBE_FACES,
  planLevels,
  projectEquirectToFace,
  tilesPerSide,
} from '@umbral/viewer-core/geometry';

export type TileManifest = {
  type: 'tiles';
  tileSize: number;
  levels: number[];
  format: 'webp';
  previewUrl: string;
  thumbUrl: string;
  source: { width: number; height: number };
};

type Options = { input: string; out: string; tileSize: number; maxFace: number; quality: number };

const PREVIEW_SIZE = { width: 2048, height: 1024 };
const THUMB_SIZE = { width: 480, height: 240 };

function readOptions(): Options {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string', short: 'o' },
      tile: { type: 'string', default: '512' },
      'max-face': { type: 'string', default: '4096' },
      quality: { type: 'string', default: '80' },
    },
  });
  const input = positionals[0];
  if (!input || !values.out) {
    console.error(
      'Usage: umbral-pano <equirect.jpg> --out <dir> [--tile 512] [--max-face 4096] [--quality 80]',
    );
    process.exit(1);
  }
  return {
    input,
    out: values.out,
    tileSize: Number(values.tile),
    maxFace: Number(values['max-face']),
    quality: Number(values.quality),
  };
}

async function writeTiles(
  face: Buffer,
  faceSize: number,
  options: Options,
  levelDir: string,
): Promise<number> {
  const count = tilesPerSide(faceSize, options.tileSize);
  const jobs: Promise<unknown>[] = [];
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      const left = col * options.tileSize;
      const top = row * options.tileSize;
      jobs.push(
        sharp(face, { raw: { width: faceSize, height: faceSize, channels: 4 } })
          .extract({
            left,
            top,
            width: Math.min(options.tileSize, faceSize - left),
            height: Math.min(options.tileSize, faceSize - top),
          })
          .removeAlpha()
          .webp({ quality: options.quality, effort: 5 })
          .toFile(path.join(levelDir, `${row}_${col}.webp`)),
      );
    }
  }
  await Promise.all(jobs);
  return jobs.length;
}

export async function buildTiles(options: Options): Promise<TileManifest> {
  const started = performance.now();
  const { data, info } = await sharp(options.input)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (Math.abs(info.width / info.height - 2) > 0.01) {
    throw new Error(`Expected a 2:1 equirectangular image, got ${info.width}x${info.height}`);
  }
  const levels = planLevels(info.width, options.maxFace);
  const topSize = levels.at(-1) ?? levels[0] ?? 512;
  await mkdir(options.out, { recursive: true });
  let tileCount = 0;

  for (const face of CUBE_FACES) {
    const faceStarted = performance.now();
    const pixels = projectEquirectToFace(
      { data, width: info.width, height: info.height },
      face,
      topSize,
    );
    const top = Buffer.from(pixels.buffer, pixels.byteOffset, pixels.byteLength);
    for (const [level, size] of levels.entries()) {
      const levelDir = path.join(options.out, String(level), face);
      await mkdir(levelDir, { recursive: true });
      const faceAtLevel =
        size === topSize
          ? top
          : await sharp(top, { raw: { width: topSize, height: topSize, channels: 4 } })
              .resize(size, size, { kernel: 'lanczos3' })
              .raw()
              .toBuffer();
      tileCount += await writeTiles(faceAtLevel, size, options, levelDir);
    }
    console.log(`  ${face}: ${Math.round(performance.now() - faceStarted)} ms`);
  }

  await sharp(options.input)
    .resize(PREVIEW_SIZE.width, PREVIEW_SIZE.height)
    .webp({ quality: 72 })
    .toFile(path.join(options.out, 'preview.webp'));
  await sharp(options.input)
    .resize(THUMB_SIZE.width, THUMB_SIZE.height)
    .webp({ quality: 70 })
    .toFile(path.join(options.out, 'thumb.webp'));

  const manifest: TileManifest = {
    type: 'tiles',
    tileSize: options.tileSize,
    levels,
    format: 'webp',
    previewUrl: 'preview.webp',
    thumbUrl: 'thumb.webp',
    source: { width: info.width, height: info.height },
  };
  await writeFile(
    path.join(options.out, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  console.log(
    `${tileCount} tiles, levels ${levels.join('/')} in ${Math.round(performance.now() - started)} ms`,
  );
  return manifest;
}

const isEntryPoint =
  process.argv[1] !== undefined && import.meta.url.endsWith(path.basename(process.argv[1]));
if (isEntryPoint) {
  const options = readOptions();
  console.log(`Building tiles for ${options.input}`);
  buildTiles(options).catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
}
