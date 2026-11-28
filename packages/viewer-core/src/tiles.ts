import type { CubeFace } from './cube';
import { CUBE_FACES, faceDirection } from './cube';
import type { Vec3 } from './math';
import { DEG_TO_RAD } from './math';

export type TileSpec = {
  baseUrl: string;
  tileSize: number;
  levels: readonly number[];
  format: 'webp' | 'jpg' | 'ktx2';
};

export type TileKey = { level: number; face: CubeFace; row: number; col: number };

export type TileRect = { s0: number; t0: number; s1: number; t1: number };

export function tilesPerSide(faceSize: number, tileSize: number): number {
  return Math.max(1, Math.ceil(faceSize / tileSize));
}

export function tileId(key: TileKey): string {
  return `${key.level}/${key.face}/${key.row}_${key.col}`;
}

export function tileUrl(spec: TileSpec, key: TileKey): string {
  const base = spec.baseUrl.endsWith('/') ? spec.baseUrl.slice(0, -1) : spec.baseUrl;
  return `${base}/${tileId(key)}.${spec.format}`;
}

export function tileRect(faceSize: number, tileSize: number, row: number, col: number): TileRect {
  const toFaceCoord = (pixel: number): number => (2 * Math.min(pixel, faceSize)) / faceSize - 1;
  return {
    s0: toFaceCoord(col * tileSize),
    s1: toFaceCoord((col + 1) * tileSize),
    t0: toFaceCoord(row * tileSize),
    t1: toFaceCoord((row + 1) * tileSize),
  };
}

export function tileCorners(face: CubeFace, rect: TileRect): Vec3[] {
  return [
    faceDirection(face, rect.s0, rect.t0),
    faceDirection(face, rect.s1, rect.t0),
    faceDirection(face, rect.s1, rect.t1),
    faceDirection(face, rect.s0, rect.t1),
  ];
}

export function allTileKeys(spec: TileSpec, level: number): TileKey[] {
  const faceSize = spec.levels[level];
  if (faceSize === undefined) return [];
  const count = tilesPerSide(faceSize, spec.tileSize);
  const keys: TileKey[] = [];
  for (const face of CUBE_FACES) {
    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) keys.push({ level, face, row, col });
    }
  }
  return keys;
}

export function chooseLevel(
  levels: readonly number[],
  viewportHeightPx: number,
  verticalFovDegrees: number,
  pixelRatio: number,
): number {
  const screenPixelsPerRadian = (viewportHeightPx * pixelRatio) / (verticalFovDegrees * DEG_TO_RAD);
  for (let level = 0; level < levels.length; level++) {
    const facePixelsPerRadian = (levels[level] ?? 0) / (Math.PI / 2);
    if (facePixelsPerRadian >= screenPixelsPerRadian) return level;
  }
  return Math.max(0, levels.length - 1);
}
