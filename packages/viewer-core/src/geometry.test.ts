import { describe, expect, it } from 'vitest';
import { CUBE_FACES, directionToFace, faceDirection } from './cube';
import {
  angularDistance,
  directionToYawPitch,
  equirectUvToYawPitch,
  horizontalFov,
  shortestYawDelta,
  wrapYaw,
  yawPitchToDirection,
  yawPitchToEquirectUv,
} from './math';
import { allTileKeys, chooseLevel, tileRect, tileUrl, tilesPerSide } from './tiles';

const spec = {
  baseUrl: '/t/showroom/',
  tileSize: 512,
  levels: [512, 1024, 2048, 4096],
  format: 'webp',
} as const;

describe('angles', () => {
  it.each([
    [190, -170],
    [-190, 170],
    [180, 180],
    [-180, 180],
    [540, 180],
  ])('wraps yaw %d to %d', (input, expected) => {
    expect(wrapYaw(input)).toBeCloseTo(expected);
  });

  it('takes the shortest way around', () => {
    expect(shortestYawDelta(170, -170)).toBeCloseTo(20);
    expect(shortestYawDelta(-170, 170)).toBeCloseTo(-20);
  });

  it('looks down -Z at yaw 0 and to +X at yaw 90', () => {
    const front = yawPitchToDirection(0, 0);
    const right = yawPitchToDirection(90, 0);
    expect(front.z).toBeCloseTo(-1);
    expect(right.x).toBeCloseTo(1);
  });

  it.each([
    [0, 0],
    [45, 30],
    [-120, -60],
    [179, 10],
  ])('round-trips yaw %d pitch %d through a direction', (yaw, pitch) => {
    const back = directionToYawPitch(yawPitchToDirection(yaw, pitch));
    expect(back.yaw).toBeCloseTo(yaw);
    expect(back.pitch).toBeCloseTo(pitch);
  });

  it('maps the equirect center to the front', () => {
    expect(equirectUvToYawPitch(0.5, 0.5)).toEqual({ yaw: 0, pitch: 0 });
    const uv = yawPitchToEquirectUv(90, 45);
    expect(uv.u).toBeCloseTo(0.75);
    expect(uv.v).toBeCloseTo(0.25);
  });

  it('measures angles between views', () => {
    expect(angularDistance({ yaw: 0, pitch: 0 }, { yaw: 90, pitch: 0 })).toBeCloseTo(90);
  });

  it('widens the horizontal field of view on wide screens', () => {
    expect(horizontalFov(90, 1)).toBeCloseTo(90);
    expect(horizontalFov(60, 16 / 9)).toBeGreaterThan(90);
  });
});

describe('cube faces', () => {
  it('points every face center along its axis', () => {
    expect(directionToYawPitch(faceDirection('nz', 0, 0))).toEqual({ yaw: 0, pitch: 0 });
    expect(directionToYawPitch(faceDirection('px', 0, 0)).yaw).toBeCloseTo(90);
    expect(directionToYawPitch(faceDirection('py', 0, 0)).pitch).toBeCloseTo(90);
  });

  it('keeps image right to the viewer right on side faces', () => {
    const left = directionToYawPitch(faceDirection('nz', -0.5, 0));
    const right = directionToYawPitch(faceDirection('nz', 0.5, 0));
    expect(right.yaw).toBeGreaterThan(left.yaw);
  });

  it('keeps image top above image bottom', () => {
    const top = directionToYawPitch(faceDirection('px', 0, -0.5));
    const bottom = directionToYawPitch(faceDirection('px', 0, 0.5));
    expect(top.pitch).toBeGreaterThan(bottom.pitch);
  });

  it.each(CUBE_FACES)('round-trips face coordinates on %s', (face) => {
    const result = directionToFace(faceDirection(face, 0.3, -0.7));
    expect(result.face).toBe(face);
    expect(result.s).toBeCloseTo(0.3);
    expect(result.t).toBeCloseTo(-0.7);
  });

  it('joins adjacent faces without gaps', () => {
    const edgeFromFront = directionToYawPitch(faceDirection('nz', 1, 0));
    const edgeFromRight = directionToYawPitch(faceDirection('px', -1, 0));
    expect(edgeFromFront.yaw).toBeCloseTo(edgeFromRight.yaw);
  });
});

describe('tiles', () => {
  it('counts tiles per side for each level', () => {
    expect(spec.levels.map((size) => tilesPerSide(size, spec.tileSize))).toEqual([1, 2, 4, 8]);
    expect(allTileKeys(spec, 1)).toHaveLength(6 * 4);
    expect(allTileKeys(spec, 9)).toEqual([]);
  });

  it('builds tile urls without double slashes', () => {
    expect(tileUrl(spec, { level: 2, face: 'px', row: 1, col: 3 })).toBe(
      '/t/showroom/2/px/1_3.webp',
    );
  });

  it('covers the whole face with tile rects', () => {
    expect(tileRect(1024, 512, 0, 0)).toEqual({ s0: -1, s1: 0, t0: -1, t1: 0 });
    const partial = tileRect(1000, 512, 1, 1);
    expect(partial.s0).toBeCloseTo(0.024);
    expect(partial.t0).toBeCloseTo(0.024);
    expect(partial.s1).toBe(1);
    expect(partial.t1).toBe(1);
  });

  it('picks the lowest level that matches the screen density', () => {
    expect(chooseLevel(spec.levels, 400, 90, 1)).toBe(0);
    expect(chooseLevel(spec.levels, 1080, 75, 1)).toBe(2);
    expect(chooseLevel(spec.levels, 1440, 40, 2)).toBe(3);
  });
});
