import type { AvatarPortrait, PortraitTemperament, TiledPanorama } from '@umbral/schema';
import { avatarPortraitSchema } from '@umbral/schema';
import portraits from './portraits.json';

export const DEMO_TILE_LEVELS = [512, 1024, 2048];

export function sceneTiles(path: string): TiledPanorama {
  return {
    type: 'tiles',
    baseUrl: `/tours/${path}`,
    tileSize: 512,
    levels: DEMO_TILE_LEVELS,
    previewUrl: `/tours/${path}/preview.webp`,
    format: 'webp',
  };
}

export function guidePortrait(
  guide: keyof typeof portraits,
  temperament: PortraitTemperament,
): AvatarPortrait {
  return avatarPortraitSchema.parse({ ...portraits[guide], temperament });
}

export function equirectPoint(u: number, v: number): { yaw: number; pitch: number } {
  return {
    yaw: Math.round((u - 0.5) * 3600) / 10,
    pitch: Math.round((0.5 - v) * 1800) / 10,
  };
}
