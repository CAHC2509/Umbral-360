import type { CubeFace } from './cube';
import { faceDirection } from './cube';

export type RgbaImage = { data: Uint8Array | Uint8ClampedArray; width: number; height: number };

const TWO_PI = Math.PI * 2;
const TILE_ALIGNMENT = 512;
const MIN_LEVEL_SIZE = 512;
const MAX_FACE_SIZE = 4096;

export function projectEquirectToFace(
  source: RgbaImage,
  face: CubeFace,
  size: number,
): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(size * size * 4);
  const { data, width, height } = source;
  const direction = { x: 0, y: 0, z: 0 };

  for (let j = 0; j < size; j++) {
    const t = (2 * (j + 0.5)) / size - 1;
    for (let i = 0; i < size; i++) {
      const s = (2 * (i + 0.5)) / size - 1;
      faceDirection(face, s, t, direction);
      const length = Math.hypot(direction.x, direction.y, direction.z);
      const yaw = Math.atan2(direction.x, -direction.z);
      const pitch = Math.asin(direction.y / length);

      const u = (yaw / TWO_PI + 0.5) * width - 0.5;
      const v = (0.5 - pitch / Math.PI) * height - 0.5;
      const x0 = Math.floor(u);
      const y0 = Math.floor(v);
      const fx = u - x0;
      const fy = v - y0;
      const xa = ((x0 % width) + width) % width;
      const xb = (xa + 1) % width;
      const ya = Math.min(height - 1, Math.max(0, y0));
      const yb = Math.min(height - 1, Math.max(0, y0 + 1));

      const i00 = (ya * width + xa) * 4;
      const i10 = (ya * width + xb) * 4;
      const i01 = (yb * width + xa) * 4;
      const i11 = (yb * width + xb) * 4;
      const o = (j * size + i) * 4;
      for (let c = 0; c < 3; c++) {
        const top = (data[i00 + c] ?? 0) * (1 - fx) + (data[i10 + c] ?? 0) * fx;
        const bottom = (data[i01 + c] ?? 0) * (1 - fx) + (data[i11 + c] ?? 0) * fx;
        out[o + c] = top * (1 - fy) + bottom * fy;
      }
      out[o + 3] = 255;
    }
  }
  return out;
}

export function planLevels(equirectWidth: number, maxFaceSize = MAX_FACE_SIZE): number[] {
  const target = Math.ceil(equirectWidth / 4 / TILE_ALIGNMENT) * TILE_ALIGNMENT;
  const top = Math.max(MIN_LEVEL_SIZE, Math.min(maxFaceSize, target));
  const levels: number[] = [];
  for (let size = MIN_LEVEL_SIZE; size < top; size *= 2) levels.push(size);
  levels.push(top);
  return levels;
}
