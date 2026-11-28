import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { OverlayOptions } from 'sharp';
import sharp from 'sharp';
import type { Rect, RgbaFrame } from './rig';
import { cropLayer, faceError, layerMask, packShelves, registerFace, warpFrame } from './rig';
import type { ExtractedFrame, RgbImage } from './sheet';
import { GRID_COLUMNS, detectGrid, extractFrame, findCellFloor } from './sheet';

type Viseme = 'closed' | 'open' | 'mid' | 'round';
type LayerName = 'eyes' | 'mouth';
type Box = [x: number, y: number, width: number, height: number];
type Guide = {
  id: string;
  source: string;
  frames: Record<'rest' | Viseme, number>;
  gestures: Record<string, number>;
  scale: number;
  offsetY: number;
  rig: { eyes: Box; mouth: Box; neck: [x: number, y: number] };
};
type Variant = { frame: number; layer: LayerName; crop: Uint8Array };
type Built = {
  guide: Guide;
  base: RgbaFrame;
  layers: Record<LayerName, { rect: Rect; variants: Variant[] }>;
  meta: Record<string, unknown>;
};
type GestureCue = { kind: string; eyes?: number; mouth?: number };

const FIGURE_HEIGHT = 1.1;
const HEADROOM = 0.08;
const MIN_HEADROOM = 0.03;
const FACE_MARGIN = 16;
const FEATHER = 7;
const ATLAS_GAP = 4;
const MAX_FACE_ERROR = 40;
const VISEMES: readonly Viseme[] = ['closed', 'open', 'mid', 'round'];
const LAYERS: readonly LayerName[] = ['eyes', 'mouth'];
const GESTURE_LAYERS: Record<string, readonly LayerName[]> = {
  glance: ['eyes'],
  wink: ['eyes'],
  blink: ['eyes'],
  grin: ['eyes', 'mouth'],
  tilt: [],
};
const QA_BACKGROUND = { r: 21, g: 27, b: 38, alpha: 1 };

const { values } = parseArgs({
  options: {
    manifest: { type: 'string', default: 'guides.json' },
    sources: { type: 'string', default: '../../assets-src/guides' },
    out: { type: 'string', default: '../../apps/web/public/avatars' },
    meta: { type: 'string', default: '../../packages/demo-content/src/portraits.json' },
    qa: { type: 'string' },
    'qa-scale': { type: 'string', default: '0.4' },
    size: { type: 'string', default: '384' },
  },
});

const SIZE = Number(values.size);
const QA_SCALE = Number(values['qa-scale']);

async function readSheet(path: string): Promise<RgbImage> {
  const { data, info } = await sharp(path)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, channels: info.channels };
}

async function place(frame: ExtractedFrame, scale: number, shift: number): Promise<RgbaFrame> {
  const width = Math.max(1, Math.round(frame.width * scale));
  const height = Math.max(1, Math.round(frame.height * scale));
  const resized = await sharp(frame.rgba, {
    raw: { width: frame.width, height: frame.height, channels: 4 },
  })
    .resize(width, height, { kernel: 'lanczos3' })
    .raw()
    .toBuffer();
  const left = Math.round(SIZE / 2 - frame.anchorX * scale);
  const top = Math.round(SIZE - (frame.bottom + 1) * scale + shift);
  const rgba = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < height; y++) {
    const targetY = top + y;
    if (targetY < 0 || targetY >= SIZE) continue;
    for (let x = 0; x < width; x++) {
      const targetX = left + x;
      if (targetX < 0 || targetX >= SIZE) continue;
      const source = (y * width + x) * 4;
      const target = (targetY * SIZE + targetX) * 4;
      rgba[target] = resized[source] ?? 0;
      rgba[target + 1] = resized[source + 1] ?? 0;
      rgba[target + 2] = resized[source + 2] ?? 0;
      rgba[target + 3] = resized[source + 3] ?? 0;
    }
  }
  return { rgba, size: SIZE };
}

function toRect([x, y, width, height]: Box): Rect {
  return { x, y, width, height };
}

function union(a: Rect, b: Rect, margin: number): Rect {
  const x = Math.max(0, Math.min(a.x, b.x) - margin);
  const y = Math.max(0, Math.min(a.y, b.y) - margin);
  const right = Math.min(SIZE, Math.max(a.x + a.width, b.x + b.width) + margin);
  const bottom = Math.min(SIZE, Math.max(a.y + a.height, b.y + b.height) + margin);
  return { x, y, width: right - x, height: bottom - y };
}

function pasteRaw(
  target: Uint8Array,
  targetWidth: number,
  source: Uint8Array,
  size: { width: number; height: number },
  at: { x: number; y: number },
): void {
  for (let y = 0; y < size.height; y++) {
    target.set(
      source.subarray(y * size.width * 4, (y + 1) * size.width * 4),
      ((at.y + y) * targetWidth + at.x) * 4,
    );
  }
}

function composeOver(base: RgbaFrame, crop: Uint8Array, rect: Rect): Uint8Array {
  const out = Uint8Array.from(base.rgba);
  for (let y = 0; y < rect.height; y++) {
    for (let x = 0; x < rect.width; x++) {
      const source = (y * rect.width + x) * 4;
      const target = ((rect.y + y) * SIZE + rect.x + x) * 4;
      const alpha = (crop[source + 3] ?? 0) / 255;
      const below = (out[target + 3] ?? 0) / 255;
      const outAlpha = alpha + below * (1 - alpha);
      for (let channel = 0; channel < 3; channel++) {
        const value =
          (crop[source + channel] ?? 0) * alpha +
          (out[target + channel] ?? 0) * below * (1 - alpha);
        out[target + channel] = outAlpha > 0 ? Math.round(value / outAlpha) : 0;
      }
      out[target + 3] = Math.round(outAlpha * 255);
    }
  }
  return out;
}

async function processGuide(guide: Guide, sourcesDir: string, outDir: string): Promise<Built> {
  const image = await readSheet(join(sourcesDir, guide.source));
  const grid = detectGrid(image);
  const floors = grid.rows.map((row) => findCellFloor(image, grid.columns, row));
  const cell = (number: number): ExtractedFrame => {
    const index = number - 1;
    const rowIndex = Math.floor(index / GRID_COLUMNS);
    const column = grid.columns[index % GRID_COLUMNS];
    const row = grid.rows[rowIndex];
    if (!column || !row)
      throw new Error(`${guide.id}: frame ${String(number)} is outside the grid`);
    return extractFrame(image, column, row, floors[rowIndex]);
  };

  const rest = cell(guide.frames.rest);
  const restHeight = rest.bottom + 1 - rest.top;
  const scale = ((SIZE * FIGURE_HEIGHT) / restHeight) * guide.scale;
  const shift = Math.max(0, restHeight * scale - (1 - HEADROOM) * SIZE) + guide.offsetY * SIZE;
  const headroom = (SIZE - restHeight * scale + shift) / SIZE;
  if (headroom < MIN_HEADROOM) throw new Error(`${guide.id}: the head would touch the top edge`);
  const placed = (number: number): Promise<RgbaFrame> => place(cell(number), scale, shift);
  const base = await placed(guide.frames.rest);

  const rects: Record<LayerName, Rect> = {
    eyes: toRect(guide.rig.eyes),
    mouth: toRect(guide.rig.mouth),
  };
  const face = union(rects.eyes, rects.mouth, FACE_MARGIN);
  const center = { x: face.x + face.width / 2, y: face.y + face.height / 2 };
  const masks: Record<LayerName, Float32Array> = {
    eyes: layerMask(rects.eyes, FEATHER),
    mouth: layerMask(rects.mouth, FEATHER),
  };

  const aligned = new Map<number, RgbaFrame>();
  const alignedFrame = async (number: number): Promise<RgbaFrame> => {
    const cached = aligned.get(number);
    if (cached) return cached;
    const frame = await placed(number);
    const similarity = registerFace(base, frame, face);
    const error = faceError(base, frame, face, similarity);
    process.stdout.write(
      `  ${guide.id} #${String(number)}: shift ${similarity.dx.toFixed(1)},${similarity.dy.toFixed(1)} scale ${similarity.scale.toFixed(3)} angle ${similarity.angle.toFixed(1)}° error ${error.toFixed(1)}\n`,
    );
    if (error > MAX_FACE_ERROR)
      throw new Error(`${guide.id}: frame ${String(number)} does not line up with the base face`);
    const warped = warpFrame(frame, similarity, center);
    aligned.set(number, warped);
    return warped;
  };

  const variants: Record<LayerName, Variant[]> = { eyes: [], mouth: [] };
  const variantOf = async (layer: LayerName, number: number): Promise<number | null> => {
    if (number === guide.frames.rest) return null;
    const existing = variants[layer].findIndex((variant) => variant.frame === number);
    if (existing >= 0) return existing;
    const crop = cropLayer(await alignedFrame(number), rects[layer], masks[layer]);
    variants[layer].push({ frame: number, layer, crop });
    return variants[layer].length - 1;
  };

  const visemes: Record<Viseme, number | null> = {
    closed: null,
    open: null,
    mid: null,
    round: null,
  };
  for (const viseme of VISEMES) visemes[viseme] = await variantOf('mouth', guide.frames[viseme]);

  const gestures: GestureCue[] = [];
  for (const [kind, number] of Object.entries(guide.gestures)) {
    const cue: GestureCue = { kind };
    for (const layer of GESTURE_LAYERS[kind] ?? []) {
      const index = await variantOf(layer, number);
      if (index !== null) cue[layer] = index;
    }
    gestures.push(cue);
  }

  const all = [...variants.eyes, ...variants.mouth];
  const packed = packShelves(
    all.map((variant) => rects[variant.layer]),
    SIZE,
    SIZE + ATLAS_GAP,
    ATLAS_GAP,
  );
  const sheetHeight = packed.height;
  const atlas = new Uint8Array(SIZE * sheetHeight * 4);
  pasteRaw(atlas, SIZE, base.rgba, { width: SIZE, height: SIZE }, { x: 0, y: 0 });
  all.forEach((variant, index) => {
    const at = packed.placements[index];
    if (at) pasteRaw(atlas, SIZE, variant.crop, rects[variant.layer], at);
  });
  await sharp(atlas, { raw: { width: SIZE, height: sheetHeight, channels: 4 } })
    .webp({ quality: 88, alphaQuality: 95, effort: 6, smartSubsample: true })
    .toFile(join(outDir, `${guide.id}.webp`));

  const layerMeta = (layer: LayerName): Record<string, unknown> => ({
    ...rects[layer],
    variants: variants[layer].map((variant) => {
      const at = packed.placements[all.indexOf(variant)];
      if (!at) throw new Error('missing placement');
      return at;
    }),
  });
  const meta = {
    sheetUrl: `/avatars/${guide.id}.webp`,
    sheetWidth: SIZE,
    sheetHeight,
    frameSize: SIZE,
    neck: { x: guide.rig.neck[0], y: guide.rig.neck[1] },
    eyes: layerMeta('eyes'),
    mouth: layerMeta('mouth'),
    visemes,
    gestures,
  };
  process.stdout.write(
    `${guide.id}: scale ${scale.toFixed(3)}, headroom ${(headroom * 100).toFixed(1)}%, ${String(variants.eyes.length)} eye and ${String(variants.mouth.length)} mouth variants, sheet ${String(SIZE)}x${String(sheetHeight)}\n`,
  );
  return {
    guide,
    base,
    layers: {
      eyes: { rect: rects.eyes, variants: variants.eyes },
      mouth: { rect: rects.mouth, variants: variants.mouth },
    },
    meta,
  };
}

function outline(rect: Rect, color: string): Buffer {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(SIZE)}" height="${String(SIZE)}"><rect x="${String(rect.x + 0.5)}" y="${String(rect.y + 0.5)}" width="${String(rect.width - 1)}" height="${String(rect.height - 1)}" fill="none" stroke="${color}" stroke-width="1.5"/></svg>`,
  );
}

async function writeQa(results: Built[], path: string): Promise<void> {
  const rows = results.map((result) => {
    const tiles = [Buffer.from(result.base.rgba)];
    for (const layer of LAYERS) {
      const { rect, variants } = result.layers[layer];
      for (const variant of variants)
        tiles.push(Buffer.from(composeOver(result.base, variant.crop, rect)));
    }
    return { result, tiles };
  });
  const columns = Math.max(...rows.map((row) => row.tiles.length));
  const composites: OverlayOptions[] = [];
  rows.forEach((row, rowIndex) => {
    row.tiles.forEach((tile, column) => {
      composites.push({
        input: tile,
        raw: { width: SIZE, height: SIZE, channels: 4 },
        left: column * SIZE,
        top: rowIndex * SIZE,
      });
    });
    composites.push(
      { input: outline(row.result.layers.eyes.rect, '#7aa7ff'), left: 0, top: rowIndex * SIZE },
      { input: outline(row.result.layers.mouth.rect, '#ff7a9a'), left: 0, top: rowIndex * SIZE },
    );
  });
  const full = await sharp({
    create: {
      width: columns * SIZE,
      height: rows.length * SIZE,
      channels: 4,
      background: QA_BACKGROUND,
    },
  })
    .composite(composites)
    .png()
    .toBuffer();
  await sharp(full)
    .resize({ width: Math.round(columns * SIZE * QA_SCALE) })
    .png()
    .toFile(path);
}

const guides = JSON.parse(await readFile(resolve(values.manifest), 'utf8')) as Guide[];
const outDir = resolve(values.out);
await mkdir(outDir, { recursive: true });
const results: Built[] = [];
for (const guide of guides)
  results.push(await processGuide(guide, resolve(values.sources), outDir));
await writeFile(
  resolve(values.meta),
  `${JSON.stringify(Object.fromEntries(results.map((result) => [result.guide.id, result.meta])), null, 2)}\n`,
);
if (values.qa) await writeQa(results, resolve(values.qa));
