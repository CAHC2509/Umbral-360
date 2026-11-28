import type { Hotspot, HotspotType, LocalizedText, Scene, Tour } from '@umbral/schema';
import { findUnreachableScenes, localize, validateTourGraph } from '@umbral/schema';

export type EditorIssue = {
  key: 'unreachable' | 'emptyLabel' | 'graph';
  sceneName: string;
  detail?: string;
};

export function newHotspot(
  type: HotspotType,
  yaw: number,
  pitch: number,
  label: LocalizedText,
  defaults: { productId?: string; sceneId?: string },
): Hotspot {
  const base = { id: `hs-${crypto.randomUUID().slice(0, 8)}`, yaw, pitch, label };
  switch (type) {
    case 'product':
      return { ...base, type, productId: defaults.productId ?? '' };
    case 'scene-link':
      return { ...base, type, targetSceneId: defaults.sceneId ?? '' };
    case 'video':
      return { ...base, type, videoUrl: '' };
    case 'link':
      return { ...base, type, url: 'https://example.com' };
    case 'info':
      return { ...base, type, body: { es: '', en: '' } };
  }
}

export function convertHotspot(
  hotspot: Hotspot,
  type: HotspotType,
  defaults: { productId?: string; sceneId?: string },
): Hotspot {
  if (hotspot.type === type) return hotspot;
  const converted = newHotspot(type, hotspot.yaw, hotspot.pitch, hotspot.label, defaults);
  return { ...converted, id: hotspot.id };
}

export function updateScene(tour: Tour, sceneId: string, change: (scene: Scene) => Scene): Tour {
  return {
    ...tour,
    scenes: tour.scenes.map((scene) => (scene.id === sceneId ? change(scene) : scene)),
  };
}

export function updateHotspot(
  tour: Tour,
  sceneId: string,
  hotspotId: string,
  change: (hotspot: Hotspot) => Hotspot,
): Tour {
  return updateScene(tour, sceneId, (scene) => ({
    ...scene,
    hotspots: scene.hotspots.map((hotspot) =>
      hotspot.id === hotspotId ? change(hotspot) : hotspot,
    ),
  }));
}

export function removeHotspot(tour: Tour, sceneId: string, hotspotId: string): Tour {
  return updateScene(tour, sceneId, (scene) => ({
    ...scene,
    hotspots: scene.hotspots.filter((hotspot) => hotspot.id !== hotspotId),
  }));
}

export function removeScene(tour: Tour, sceneId: string): Tour {
  if (tour.scenes.length <= 1) return tour;
  const scenes = tour.scenes
    .filter((scene) => scene.id !== sceneId)
    .map((scene) => ({
      ...scene,
      hotspots: scene.hotspots.filter(
        (hotspot) => hotspot.type !== 'scene-link' || hotspot.targetSceneId !== sceneId,
      ),
    }));
  return {
    ...tour,
    scenes,
    startSceneId:
      tour.startSceneId === sceneId ? (scenes[0]?.id ?? tour.startSceneId) : tour.startSceneId,
  };
}

export function linkScenes(tour: Tour, sourceId: string, targetId: string): Tour {
  const target = tour.scenes.find((scene) => scene.id === targetId);
  if (!target || sourceId === targetId) return tour;
  const source = tour.scenes.find((scene) => scene.id === sourceId);
  if (
    source?.hotspots.some(
      (hotspot) => hotspot.type === 'scene-link' && hotspot.targetSceneId === targetId,
    )
  )
    return tour;
  return updateScene(tour, sourceId, (scene) => ({
    ...scene,
    hotspots: [
      ...scene.hotspots,
      newHotspot(
        'scene-link',
        scene.initialView.yaw,
        -30,
        { ...target.name },
        { sceneId: targetId },
      ),
    ],
  }));
}

export function unlinkScenes(tour: Tour, sourceId: string, targetId: string): Tour {
  return updateScene(tour, sourceId, (scene) => ({
    ...scene,
    hotspots: scene.hotspots.filter(
      (hotspot) => hotspot.type !== 'scene-link' || hotspot.targetSceneId !== targetId,
    ),
  }));
}

export function editorIssues(tour: Tour): EditorIssue[] {
  const issues: EditorIssue[] = [];
  const nameOf = (id: string): string =>
    localize(tour.scenes.find((scene) => scene.id === id)?.name ?? { es: id, en: id }, 'es');
  for (const issue of validateTourGraph(tour))
    issues.push({ key: 'graph', sceneName: '', detail: issue.message });
  for (const id of findUnreachableScenes(tour))
    issues.push({ key: 'unreachable', sceneName: nameOf(id) });
  for (const scene of tour.scenes) {
    if (scene.hotspots.some((hotspot) => !hotspot.label.es.trim() && !hotspot.label.en.trim())) {
      issues.push({ key: 'emptyLabel', sceneName: localize(scene.name, 'es') });
    }
    for (const hotspot of scene.hotspots) {
      if (hotspot.type === 'product' && !hotspot.productId)
        issues.push({
          key: 'graph',
          sceneName: localize(scene.name, 'es'),
          detail: 'product hotspot without product',
        });
    }
  }
  return issues;
}
