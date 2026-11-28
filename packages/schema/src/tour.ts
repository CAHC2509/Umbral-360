import { z } from 'zod';
import { avatarSchema } from './avatar';
import { productSchema } from './catalog';
import { idSchema, localizedTextSchema, slugSchema } from './common';
import { tenantSchema } from './tenant';
import { assetUrlSchema, webLinkSchema } from './url';

export const viewSchema = z.object({
  yaw: z.number().min(-180).max(180),
  pitch: z.number().min(-90).max(90),
  fov: z.number().min(30).max(110),
});
export type View = z.infer<typeof viewSchema>;

export const CUBE_FACES = ['px', 'nx', 'py', 'ny', 'pz', 'nz'] as const;
export type CubeFace = (typeof CUBE_FACES)[number];

export const tiledPanoramaSchema = z.object({
  type: z.literal('tiles'),
  baseUrl: assetUrlSchema,
  tileSize: z.number().int().positive(),
  levels: z.array(z.number().int().positive()).min(1),
  previewUrl: assetUrlSchema,
  format: z.enum(['webp', 'jpg']),
});

export const equirectPanoramaSchema = z.object({
  type: z.literal('equirect'),
  url: assetUrlSchema,
  previewUrl: assetUrlSchema.optional(),
});

export const panoramaSchema = z.discriminatedUnion('type', [
  tiledPanoramaSchema,
  equirectPanoramaSchema,
]);
export type Panorama = z.infer<typeof panoramaSchema>;
export type TiledPanorama = z.infer<typeof tiledPanoramaSchema>;

const hotspotBase = {
  id: idSchema,
  yaw: z.number().min(-180).max(180),
  pitch: z.number().min(-90).max(90),
  label: localizedTextSchema,
};

export const hotspotSchema = z.discriminatedUnion('type', [
  z.object({ ...hotspotBase, type: z.literal('scene-link'), targetSceneId: idSchema }),
  z.object({ ...hotspotBase, type: z.literal('product'), productId: idSchema }),
  z.object({ ...hotspotBase, type: z.literal('info'), body: localizedTextSchema }),
  z.object({
    ...hotspotBase,
    type: z.literal('video'),
    videoUrl: assetUrlSchema,
    posterUrl: assetUrlSchema.optional(),
  }),
  z.object({ ...hotspotBase, type: z.literal('link'), url: webLinkSchema }),
]);
export type Hotspot = z.infer<typeof hotspotSchema>;
export type HotspotType = Hotspot['type'];

export const sceneSchema = z.object({
  id: idSchema,
  name: localizedTextSchema,
  description: localizedTextSchema,
  panorama: panoramaSchema,
  initialView: viewSchema,
  hotspots: z.array(hotspotSchema),
  ambientAudioUrl: z.string().min(1).optional(),
});
export type Scene = z.infer<typeof sceneSchema>;

export const tourSchema = z.object({
  id: idSchema,
  tenantId: idSchema,
  slug: slugSchema,
  title: localizedTextSchema,
  description: localizedTextSchema,
  startSceneId: idSchema,
  avatarIds: z.array(idSchema),
  scenes: z.array(sceneSchema).min(1),
});
export type Tour = z.infer<typeof tourSchema>;

export const tourDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  version: z.number().int().positive(),
  publishedAt: z.iso.datetime(),
  tenant: tenantSchema,
  tour: tourSchema,
  products: z.array(productSchema),
  avatars: z.array(avatarSchema),
});
export type TourDocument = z.infer<typeof tourDocumentSchema>;

export type TourIssue = { path: string; message: string };

export function validateTourGraph(tour: Tour): TourIssue[] {
  const issues: TourIssue[] = [];
  const sceneIds = new Set(tour.scenes.map((scene) => scene.id));

  if (!sceneIds.has(tour.startSceneId)) {
    issues.push({ path: 'startSceneId', message: `Unknown start scene "${tour.startSceneId}"` });
  }
  if (sceneIds.size !== tour.scenes.length) {
    issues.push({ path: 'scenes', message: 'Scene ids must be unique' });
  }

  tour.scenes.forEach((scene, sceneIndex) => {
    const hotspotIds = new Set<string>();
    scene.hotspots.forEach((hotspot, hotspotIndex) => {
      const path = `scenes.${sceneIndex}.hotspots.${hotspotIndex}`;
      if (hotspotIds.has(hotspot.id)) {
        issues.push({ path, message: `Duplicate hotspot id "${hotspot.id}"` });
      }
      hotspotIds.add(hotspot.id);
      if (hotspot.type === 'scene-link' && !sceneIds.has(hotspot.targetSceneId)) {
        issues.push({ path, message: `Link to unknown scene "${hotspot.targetSceneId}"` });
      }
    });
  });

  return issues;
}

export function findUnreachableScenes(tour: Tour): string[] {
  const visited = new Set<string>([tour.startSceneId]);
  const queue = [tour.startSceneId];
  const byId = new Map(tour.scenes.map((scene) => [scene.id, scene]));

  while (queue.length > 0) {
    const current = byId.get(queue.shift() ?? '');
    if (!current) continue;
    for (const hotspot of current.hotspots) {
      if (hotspot.type !== 'scene-link' || visited.has(hotspot.targetSceneId)) continue;
      visited.add(hotspot.targetSceneId);
      queue.push(hotspot.targetSceneId);
    }
  }

  return tour.scenes.filter((scene) => !visited.has(scene.id)).map((scene) => scene.id);
}
