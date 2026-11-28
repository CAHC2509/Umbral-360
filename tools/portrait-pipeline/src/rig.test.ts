import { describe, expect, it } from 'vitest';
import type { RgbaFrame } from './rig';
import { cropLayer, layerMask, packShelves, registerFace, warpFrame } from './rig';

const SIZE = 96;
const FACE = { x: 24, y: 24, width: 48, height: 48 };
const CENTER = { x: FACE.x + FACE.width / 2, y: FACE.y + FACE.height / 2 };

function drawFace(shiftX: number, shiftY: number, angleDegrees: number): RgbaFrame {
  const rgba = new Uint8Array(SIZE * SIZE * 4);
  const cos = Math.cos((angleDegrees * Math.PI) / 180);
  const sin = Math.sin((angleDegrees * Math.PI) / 180);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const rx = x - CENTER.x - shiftX;
      const ry = y - CENTER.y - shiftY;
      const u = cos * rx + sin * ry;
      const v = -sin * rx + cos * ry;
      const index = (y * SIZE + x) * 4;
      const inHead = u * u + v * v < 26 * 26;
      const eye = (u + 10) ** 2 + (v + 7) ** 2 < 36 || (u - 10) ** 2 + (v + 7) ** 2 < 36;
      const mouth = Math.abs(v - 11) < 3 && Math.abs(u) < 16;
      const ink = eye || mouth;
      rgba[index] = ink ? 30 : 230;
      rgba[index + 1] = ink ? 30 : 170;
      rgba[index + 2] = ink ? 40 : 120;
      rgba[index + 3] = inHead ? 255 : 0;
    }
  }
  return { rgba, size: SIZE };
}

describe('face registration', () => {
  it('recovers the shift and rotation of a redrawn face', () => {
    const base = drawFace(0, 0, 0);
    const moved = drawFace(5, -4, 6);
    const found = registerFace(base, moved, FACE);
    const back = warpFrame(moved, found, CENTER);
    let mismatch = 0;
    let compared = 0;
    for (let y = FACE.y; y < FACE.y + FACE.height; y++) {
      for (let x = FACE.x; x < FACE.x + FACE.width; x++) {
        const index = (y * SIZE + x) * 4;
        if (base.rgba[index + 3] !== 255) continue;
        compared += 1;
        if (Math.abs((base.rgba[index] ?? 0) - (back.rgba[index] ?? 0)) > 80) mismatch += 1;
      }
    }
    expect(Math.abs(found.angle - 6)).toBeLessThanOrEqual(1);
    expect(mismatch / compared).toBeLessThan(0.05);
  });

  it('keeps an identical frame where it is', () => {
    const base = drawFace(0, 0, 0);
    const found = registerFace(base, base, FACE);
    expect(Math.abs(found.dx) + Math.abs(found.dy) + Math.abs(found.angle)).toBeLessThan(0.6);
    expect(found.scale).toBeCloseTo(1, 2);
  });
});

describe('layer crops', () => {
  it('fades the crop edges to transparent and keeps the centre opaque', () => {
    const rect = { x: 10, y: 10, width: 40, height: 20 };
    const mask = layerMask(rect, 6);
    const crop = cropLayer(drawFace(0, 0, 0), rect, mask);
    const alphaAt = (x: number, y: number): number => crop[(y * rect.width + x) * 4 + 3] ?? 0;
    expect(mask[10 * rect.width + 20]).toBe(1);
    expect(mask[0]).toBe(0);
    expect(alphaAt(0, 10)).toBe(0);
  });

  it('packs crops on shelves below the base frame', () => {
    const packed = packShelves(
      [
        { width: 60, height: 20 },
        { width: 60, height: 30 },
        { width: 60, height: 10 },
      ],
      128,
      96,
      2,
    );
    expect(packed.placements).toEqual([
      { x: 0, y: 96 },
      { x: 62, y: 96 },
      { x: 0, y: 128 },
    ]);
    expect(packed.height).toBe(138);
  });
});
