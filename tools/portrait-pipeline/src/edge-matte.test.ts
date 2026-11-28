import { describe, expect, it } from 'vitest';
import { matteEdges } from './edge-matte';

const SIZE = 40;
const INK = [150, 70, 30] as const;

function disk(outline: boolean): { rgb: Uint8Array; figure: Uint8Array } {
  const rgb = new Uint8Array(SIZE * SIZE * 3);
  const figure = new Uint8Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const distance = Math.hypot(x - 20, y - 20);
      const coverage = Math.min(1, Math.max(0, 14 - distance));
      const dark = outline && distance > 12 && distance <= 13.5;
      const pixel = y * SIZE + x;
      for (let channel = 0; channel < 3; channel++) {
        const ink = dark ? 20 : (INK[channel] ?? 0);
        rgb[pixel * 3 + channel] = Math.round(ink * coverage + 255 * (1 - coverage));
      }
      figure[pixel] = distance < 14.6 ? 1 : 0;
    }
  }
  return { rgb, figure };
}

function lightness(rgba: Uint8Array, pixel: number): number {
  return ((rgba[pixel * 4] ?? 0) + (rgba[pixel * 4 + 1] ?? 0) + (rgba[pixel * 4 + 2] ?? 0)) / 3;
}

describe('matteEdges', () => {
  it('turns the white blended into the outline into transparency', () => {
    const { rgb, figure } = disk(false);
    const rgba = matteEdges(rgb, figure, SIZE, SIZE);
    const inkLightness = (INK[0] + INK[1] + INK[2]) / 3;
    for (let pixel = 0; pixel < figure.length; pixel++) {
      if (!figure[pixel] || (rgba[pixel * 4 + 3] ?? 0) === 0) continue;
      expect(lightness(rgba, pixel)).toBeLessThan(inkLightness + 12);
    }
    const rim = 20 * SIZE + 34;
    expect(rgba[rim * 4 + 3]).toBeLessThan(255);
    expect(rgba[(20 * SIZE + 20) * 4 + 3]).toBe(255);
  });

  it('keeps a dark outline that is darker than the fill', () => {
    const { rgb, figure } = disk(true);
    const rgba = matteEdges(rgb, figure, SIZE, SIZE);
    const outlinePixel = 20 * SIZE + 33;
    expect(rgba[outlinePixel * 4 + 3]).toBe(255);
    expect(lightness(rgba, outlinePixel)).toBeLessThan(40);
  });

  it('leaves the bottom row opaque where the figure is cut by the frame', () => {
    const rgb = new Uint8Array(4 * 4 * 3).fill(200);
    const figure = new Uint8Array(16).fill(1);
    const rgba = matteEdges(rgb, figure, 4, 4);
    expect(rgba[(3 * 4 + 1) * 4 + 3]).toBe(255);
  });
});
