import { matteEdges } from './edge-matte';

export type Span = readonly [start: number, end: number];

export type RgbImage = {
  data: Uint8Array;
  width: number;
  height: number;
  channels: number;
};

export type ExtractedFrame = {
  rgba: Uint8Array;
  width: number;
  height: number;
  anchorX: number;
  bottom: number;
  top: number;
};

export const GRID_COLUMNS = 4;
export const GRID_ROWS = 2;
const INK_SATURATION = 28;
const INK_DARKNESS = 120;
const MIN_INK_PER_LINE = 3;
const MIN_SPAN = 20;
const BACKGROUND_FLOOR = 243;
const TORSO_SHARE = 0.18;
const CROP_MARGIN = 6;
const LINE_SEARCH = 6;
const LINE_COVERAGE = 0.6;
const LINE_CLEARANCE = 1;

function isInk(image: RgbImage, x: number, y: number): boolean {
  const index = (y * image.width + x) * image.channels;
  const r = image.data[index] ?? 255;
  const g = image.data[index + 1] ?? 255;
  const b = image.data[index + 2] ?? 255;
  const max = Math.max(r, g, b);
  return max - Math.min(r, g, b) > INK_SATURATION || max < INK_DARKNESS;
}

export function findSpans(profile: readonly number[], minCount: number, minLength: number): Span[] {
  const spans: Span[] = [];
  let start = -1;
  profile.forEach((count, index) => {
    if (count > minCount && start < 0) start = index;
    if (count <= minCount && start >= 0) {
      if (index - 1 - start > minLength) spans.push([start, index - 1]);
      start = -1;
    }
  });
  if (start >= 0 && profile.length - 1 - start > minLength) spans.push([start, profile.length - 1]);
  return spans;
}

export function detectGrid(image: RgbImage): { columns: Span[]; rows: Span[] } {
  const columns = new Array<number>(image.width).fill(0);
  const rows = new Array<number>(image.height).fill(0);
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      if (!isInk(image, x, y)) continue;
      columns[x] = (columns[x] ?? 0) + 1;
      rows[y] = (rows[y] ?? 0) + 1;
    }
  }
  const grid = {
    columns: findSpans(columns, MIN_INK_PER_LINE, MIN_SPAN),
    rows: findSpans(rows, MIN_INK_PER_LINE, MIN_SPAN),
  };
  if (grid.columns.length !== GRID_COLUMNS || grid.rows.length !== GRID_ROWS) {
    throw new Error(
      `Expected a ${String(GRID_COLUMNS)}x${String(GRID_ROWS)} grid, found ${String(grid.columns.length)}x${String(grid.rows.length)}`,
    );
  }
  return grid;
}

function isBackground(data: Uint8Array, index: number): boolean {
  return (
    (data[index] ?? 0) >= BACKGROUND_FLOOR &&
    (data[index + 1] ?? 0) >= BACKGROUND_FLOOR &&
    (data[index + 2] ?? 0) >= BACKGROUND_FLOOR
  );
}

function floodBackground(rgb: Uint8Array, width: number, height: number): Uint8Array {
  const background = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;
  const seed = (x: number, y: number): void => {
    const pixel = y * width + x;
    if (background[pixel] || !isBackground(rgb, pixel * 3)) return;
    background[pixel] = 1;
    queue[tail++] = pixel;
  };
  for (let x = 0; x < width; x++) {
    seed(x, 0);
    seed(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    seed(0, y);
    seed(width - 1, y);
  }
  while (head < tail) {
    const pixel = queue[head++] ?? 0;
    const x = pixel % width;
    const y = (pixel - x) / width;
    if (x > 0) seed(x - 1, y);
    if (x < width - 1) seed(x + 1, y);
    if (y > 0) seed(x, y - 1);
    if (y < height - 1) seed(x, y + 1);
  }
  return background;
}

function largestComponent(figure: Uint8Array, width: number, height: number): Uint8Array {
  const labels = new Int32Array(width * height);
  const queue = new Int32Array(width * height);
  let best = 0;
  let bestSize = 0;
  let label = 0;
  for (let start = 0; start < figure.length; start++) {
    if (!figure[start] || labels[start]) continue;
    label += 1;
    let head = 0;
    let tail = 0;
    labels[start] = label;
    queue[tail++] = start;
    while (head < tail) {
      const pixel = queue[head++] ?? 0;
      const x = pixel % width;
      const y = (pixel - x) / width;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const next = ny * width + nx;
          if (!figure[next] || labels[next]) continue;
          labels[next] = label;
          queue[tail++] = next;
        }
      }
    }
    if (tail > bestSize) {
      bestSize = tail;
      best = label;
    }
  }
  const kept = new Uint8Array(width * height);
  for (let pixel = 0; pixel < kept.length; pixel++) kept[pixel] = labels[pixel] === best ? 1 : 0;
  return kept;
}

function isPaper(image: RgbImage, x: number, y: number): boolean {
  const index = (y * image.width + x) * image.channels;
  return (
    Math.min(image.data[index] ?? 0, image.data[index + 1] ?? 0, image.data[index + 2] ?? 0) >= 238
  );
}

export function findCellFloor(image: RgbImage, columns: readonly Span[], row: Span): number {
  const gaps: number[] = [];
  for (let index = 0; index < columns.length - 1; index++) {
    const current = columns[index];
    const next = columns[index + 1];
    if (!current || !next) continue;
    const from = current[1] + CROP_MARGIN + 2;
    const to = next[0] - CROP_MARGIN - 2;
    for (let x = from; x <= to; x += 3) gaps.push(x);
  }
  for (let y = row[1] - LINE_SEARCH; y <= Math.min(image.height - 1, row[1] + LINE_SEARCH); y++) {
    const marked = gaps.filter((x) => !isPaper(image, x, y)).length;
    if (gaps.length > 0 && marked / gaps.length > LINE_COVERAGE) return y - 1 - LINE_CLEARANCE;
  }
  return row[1];
}

export function extractFrame(
  image: RgbImage,
  column: Span,
  row: Span,
  floor: number = row[1],
): ExtractedFrame {
  const left = Math.max(0, column[0] - CROP_MARGIN);
  const right = Math.min(image.width - 1, column[1] + CROP_MARGIN);
  const top = Math.max(0, row[0] - CROP_MARGIN);
  const bottomEdge = Math.min(row[1], floor);
  const width = right - left + 1;
  const height = bottomEdge - top + 1;

  const rgb = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const source = ((top + y) * image.width + left + x) * image.channels;
      const target = (y * width + x) * 3;
      rgb[target] = image.data[source] ?? 255;
      rgb[target + 1] = image.data[source + 1] ?? 255;
      rgb[target + 2] = image.data[source + 2] ?? 255;
    }
  }

  const background = floodBackground(rgb, width, height);
  const raw = new Uint8Array(width * height);
  for (let pixel = 0; pixel < raw.length; pixel++) raw[pixel] = background[pixel] ? 0 : 1;
  const figure = largestComponent(raw, width, height);

  const rgba = matteEdges(rgb, figure, width, height);
  let figureTop = height;
  let figureBottom = 0;
  for (let pixel = 0; pixel < figure.length; pixel++) {
    if (!figure[pixel]) continue;
    const y = Math.floor(pixel / width);
    figureTop = Math.min(figureTop, y);
    figureBottom = Math.max(figureBottom, y);
  }

  const torsoStart = Math.round(figureBottom - (figureBottom - figureTop) * TORSO_SHARE);
  let sumX = 0;
  let count = 0;
  for (let y = torsoStart; y <= figureBottom; y++) {
    for (let x = 0; x < width; x++) {
      if (!figure[y * width + x]) continue;
      sumX += x;
      count += 1;
    }
  }

  return {
    rgba,
    width,
    height,
    anchorX: count > 0 ? sumX / count : width / 2,
    bottom: figureBottom,
    top: figureTop,
  };
}
