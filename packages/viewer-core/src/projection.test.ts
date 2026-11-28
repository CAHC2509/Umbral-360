import { describe, expect, it } from 'vitest';
import type { CubeFace } from './cube';
import { planLevels, projectEquirectToFace } from './projection';
import type { RgbaImage } from './projection';

function quadrantEquirect(width: number, height: number): RgbaImage {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const yaw = (x / width - 0.5) * 360;
      const pitch = (0.5 - y / height) * 180;
      const offset = (y * width + x) * 4;
      if (pitch > 60) data.set([255, 255, 255, 255], offset);
      else if (pitch < -60) data.set([0, 0, 0, 255], offset);
      else if (Math.abs(yaw) < 45) data.set([255, 0, 0, 255], offset);
      else if (yaw >= 45 && yaw < 135) data.set([0, 255, 0, 255], offset);
      else if (yaw <= -45 && yaw > -135) data.set([0, 0, 255, 255], offset);
      else data.set([255, 255, 0, 255], offset);
    }
  }
  return { data, width, height };
}

function centerPixel(face: CubeFace, source: RgbaImage): number[] {
  const size = 16;
  const pixels = projectEquirectToFace(source, face, size);
  const offset = ((size / 2) * size + size / 2) * 4;
  return [...pixels.slice(offset, offset + 3)];
}

describe('projectEquirectToFace', () => {
  const source = quadrantEquirect(256, 128);

  it.each<[CubeFace, number[]]>([
    ['nz', [255, 0, 0]],
    ['px', [0, 255, 0]],
    ['nx', [0, 0, 255]],
    ['pz', [255, 255, 0]],
    ['py', [255, 255, 255]],
    ['ny', [0, 0, 0]],
  ])('samples the matching direction for face %s', (face, color) => {
    expect(centerPixel(face, source)).toEqual(color);
  });

  it('produces opaque pixels', () => {
    const pixels = projectEquirectToFace(source, 'nz', 8);
    for (let index = 3; index < pixels.length; index += 4) expect(pixels[index]).toBe(255);
  });
});

describe('planLevels', () => {
  it('matches the face size to the source resolution', () => {
    expect(planLevels(8192)).toEqual([512, 1024, 2048]);
    expect(planLevels(16384)).toEqual([512, 1024, 2048, 4096]);
    expect(planLevels(6000)).toEqual([512, 1024, 1536]);
  });

  it('keeps one level for small sources', () => {
    expect(planLevels(1024)).toEqual([512]);
  });

  it('respects a lower cap for in-browser processing', () => {
    expect(planLevels(16384, 2048)).toEqual([512, 1024, 2048]);
  });
});
