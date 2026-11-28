export type Rect = { x: number; y: number; width: number; height: number };

export type Similarity = { scale: number; angle: number; dx: number; dy: number };

export type RgbaFrame = { rgba: Uint8Array; size: number };

export type Placement = { x: number; y: number };

const IDENTITY: Similarity = { scale: 1, angle: 0, dx: 0, dy: 0 };
const DEGREES = Math.PI / 180;
const COARSE = { stride: 6, shift: 24, shiftStep: 3, scale: 0.06, scaleStep: 0.03, angle: 15 };
const COARSE_ANGLE_STEP = 3;
const FINE = { stride: 2, shift: 2, shiftStep: 0.5, scale: 0.015, scaleStep: 0.005, angle: 1.5 };
const FINE_ANGLE_STEP = 0.5;

function steps(radius: number, step: number): number[] {
  const values: number[] = [];
  for (let value = -radius; value <= radius + 1e-9; value += step)
    values.push(Math.round(value * 1e4) / 1e4);
  return values;
}

type Flat = { rgb: Float32Array; size: number };

const COARSE_BLUR = 3;

function flatten(frame: RgbaFrame): Flat {
  const { rgba, size } = frame;
  const rgb = new Float32Array(size * size * 3);
  for (let pixel = 0; pixel < size * size; pixel++) {
    const alpha = (rgba[pixel * 4 + 3] ?? 0) / 255;
    for (let channel = 0; channel < 3; channel++)
      rgb[pixel * 3 + channel] = (rgba[pixel * 4 + channel] ?? 0) * alpha + 255 * (1 - alpha);
  }
  return { rgb, size };
}

function blur(flat: Flat, radius: number): Flat {
  const { size } = flat;
  const pass = (source: Float32Array, horizontal: boolean): Float32Array => {
    const out = new Float32Array(source.length);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        for (let channel = 0; channel < 3; channel++) {
          let total = 0;
          for (let offset = -radius; offset <= radius; offset++) {
            const px = horizontal ? Math.min(size - 1, Math.max(0, x + offset)) : x;
            const py = horizontal ? y : Math.min(size - 1, Math.max(0, y + offset));
            total += source[(py * size + px) * 3 + channel] ?? 0;
          }
          out[(y * size + x) * 3 + channel] = total / (radius * 2 + 1);
        }
      }
    }
    return out;
  };
  return { rgb: pass(pass(flat.rgb, true), false), size };
}

function sample(flat: Flat, x: number, y: number, channel: number): number {
  const { rgb, size } = flat;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  let total = 0;
  for (let oy = 0; oy <= 1; oy++) {
    for (let ox = 0; ox <= 1; ox++) {
      const px = Math.min(size - 1, Math.max(0, x0 + ox));
      const py = Math.min(size - 1, Math.max(0, y0 + oy));
      total +=
        (rgb[(py * size + px) * 3 + channel] ?? 255) * (ox ? fx : 1 - fx) * (oy ? fy : 1 - fy);
    }
  }
  return total;
}

export function mapPoint(
  similarity: Similarity,
  center: Placement,
  x: number,
  y: number,
): Placement {
  const cos = Math.cos(similarity.angle * DEGREES) * similarity.scale;
  const sin = Math.sin(similarity.angle * DEGREES) * similarity.scale;
  const rx = x - center.x;
  const ry = y - center.y;
  return {
    x: center.x + cos * rx - sin * ry + similarity.dx,
    y: center.y + sin * rx + cos * ry + similarity.dy,
  };
}

function difference(
  base: Flat,
  frame: Flat,
  box: Rect,
  similarity: Similarity,
  stride: number,
): number {
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  let total = 0;
  let count = 0;
  for (let y = box.y; y < box.y + box.height; y += stride) {
    for (let x = box.x; x < box.x + box.width; x += stride) {
      const target = mapPoint(similarity, center, x, y);
      for (let channel = 0; channel < 3; channel++) {
        const delta = sample(base, x, y, channel) - sample(frame, target.x, target.y, channel);
        total += delta * delta;
      }
      count += 1;
    }
  }
  return total / Math.max(1, count);
}

function search(
  base: Flat,
  frame: Flat,
  box: Rect,
  around: Similarity,
  grid: typeof COARSE,
  angleStep: number,
): Similarity {
  let best = around;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const angle of steps(grid.angle, angleStep)) {
    for (const scale of steps(grid.scale, grid.scaleStep)) {
      for (const dy of steps(grid.shift, grid.shiftStep)) {
        for (const dx of steps(grid.shift, grid.shiftStep)) {
          const candidate = {
            scale: around.scale + scale,
            angle: around.angle + angle,
            dx: around.dx + dx,
            dy: around.dy + dy,
          };
          const score = difference(base, frame, box, candidate, grid.stride);
          if (score < bestScore) {
            bestScore = score;
            best = candidate;
          }
        }
      }
    }
  }
  return best;
}

export function registerFace(base: RgbaFrame, frame: RgbaFrame, box: Rect): Similarity {
  const sharpBase = flatten(base);
  const sharpFrame = flatten(frame);
  const coarse = search(
    blur(sharpBase, COARSE_BLUR),
    blur(sharpFrame, COARSE_BLUR),
    box,
    IDENTITY,
    COARSE,
    COARSE_ANGLE_STEP,
  );
  return search(sharpBase, sharpFrame, box, coarse, FINE, FINE_ANGLE_STEP);
}

export function faceError(
  base: RgbaFrame,
  frame: RgbaFrame,
  box: Rect,
  similarity: Similarity,
): number {
  return Math.sqrt(difference(flatten(base), flatten(frame), box, similarity, 1) / 3);
}

export function warpFrame(frame: RgbaFrame, similarity: Similarity, center: Placement): RgbaFrame {
  const { rgba, size } = frame;
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const source = mapPoint(similarity, center, x, y);
      const x0 = Math.floor(source.x);
      const y0 = Math.floor(source.y);
      const fx = source.x - x0;
      const fy = source.y - y0;
      let alpha = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let oy = 0; oy <= 1; oy++) {
        for (let ox = 0; ox <= 1; ox++) {
          const px = x0 + ox;
          const py = y0 + oy;
          if (px < 0 || py < 0 || px >= size || py >= size) continue;
          const weight = (ox ? fx : 1 - fx) * (oy ? fy : 1 - fy);
          const index = (py * size + px) * 4;
          const a = ((rgba[index + 3] ?? 0) / 255) * weight;
          alpha += a;
          r += (rgba[index] ?? 0) * a;
          g += (rgba[index + 1] ?? 0) * a;
          b += (rgba[index + 2] ?? 0) * a;
        }
      }
      const index = (y * size + x) * 4;
      if (alpha <= 0) continue;
      out[index] = Math.round(r / alpha);
      out[index + 1] = Math.round(g / alpha);
      out[index + 2] = Math.round(b / alpha);
      out[index + 3] = Math.round(Math.min(1, alpha) * 255);
    }
  }
  return { rgba: out, size };
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function layerMask(rect: Rect, feather: number): Float32Array {
  const mask = new Float32Array(rect.width * rect.height);
  const halfWidth = rect.width / 2;
  const halfHeight = rect.height / 2;
  for (let y = 0; y < rect.height; y++) {
    for (let x = 0; x < rect.width; x++) {
      const nx = Math.abs(x + 0.5 - halfWidth) / halfWidth;
      const ny = Math.abs(y + 0.5 - halfHeight) / halfHeight;
      const distance = Math.pow(Math.pow(nx, 4) + Math.pow(ny, 4), 0.25);
      const edge = feather / Math.min(halfWidth, halfHeight);
      mask[y * rect.width + x] = 1 - smoothstep(1 - edge, 1, distance);
    }
  }
  return mask;
}

export function cropLayer(frame: RgbaFrame, rect: Rect, mask: Float32Array): Uint8Array {
  const out = new Uint8Array(rect.width * rect.height * 4);
  for (let y = 0; y < rect.height; y++) {
    for (let x = 0; x < rect.width; x++) {
      const source = ((rect.y + y) * frame.size + rect.x + x) * 4;
      const target = (y * rect.width + x) * 4;
      out[target] = frame.rgba[source] ?? 0;
      out[target + 1] = frame.rgba[source + 1] ?? 0;
      out[target + 2] = frame.rgba[source + 2] ?? 0;
      out[target + 3] = Math.round((frame.rgba[source + 3] ?? 0) * (mask[y * rect.width + x] ?? 0));
    }
  }
  return out;
}

export function packShelves(
  sizes: readonly { width: number; height: number }[],
  width: number,
  top: number,
  gap: number,
): { placements: Placement[]; height: number } {
  const placements: Placement[] = [];
  let x = 0;
  let y = top;
  let shelf = 0;
  for (const size of sizes) {
    if (size.width > width) throw new Error('A layer is wider than the atlas');
    if (x + size.width > width) {
      x = 0;
      y += shelf + gap;
      shelf = 0;
    }
    placements.push({ x, y });
    x += size.width + gap;
    shelf = Math.max(shelf, size.height);
  }
  return { placements, height: y + shelf };
}
