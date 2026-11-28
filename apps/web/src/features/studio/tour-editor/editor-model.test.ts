import { findDemoTour } from '@umbral/demo-content';
import { describe, expect, it } from 'vitest';
import {
  convertHotspot,
  editorIssues,
  linkScenes,
  newHotspot,
  removeScene,
  unlinkScenes,
  updateHotspot,
} from './editor-model';

const doc = findDemoTour('casa-lumen', 'showroom');
if (!doc) throw new Error('missing demo');
const tour = doc.tour;

describe('editor model', () => {
  it('starts with a publishable demo tour', () => {
    expect(editorIssues(tour)).toEqual([]);
  });

  it('flags scenes that lose their only link', () => {
    const cut = unlinkScenes(tour, 'main-room', 'lounge');
    expect(editorIssues(cut).map((issue) => issue.key)).toContain('unreachable');
    const relinked = linkScenes(cut, 'main-room', 'lounge');
    expect(editorIssues(relinked)).toEqual([]);
  });

  it('does not duplicate links between the same scenes', () => {
    const before = tour.scenes[0]?.hotspots.length ?? 0;
    expect(linkScenes(tour, 'main-room', 'lounge').scenes[0]?.hotspots.length).toBe(before);
  });

  it('removes links pointing at a deleted scene and moves the start', () => {
    const result = removeScene(tour, 'main-room');
    expect(result.startSceneId).toBe('lounge');
    expect(
      result.scenes
        .flatMap((scene) => scene.hotspots)
        .some((hotspot) => hotspot.type === 'scene-link' && hotspot.targetSceneId === 'main-room'),
    ).toBe(false);
  });

  it('keeps the id and position when a hotspot changes type', () => {
    const hotspot = newHotspot('info', 12, -5, { es: 'x', en: 'x' }, {});
    const converted = convertHotspot(hotspot, 'product', { productId: 'cl-sofa-lino' });
    expect(converted).toMatchObject({
      id: hotspot.id,
      yaw: 12,
      pitch: -5,
      type: 'product',
      productId: 'cl-sofa-lino',
    });
  });

  it('reports empty labels before publishing', () => {
    const first = tour.scenes[0]?.hotspots[0];
    if (!first) throw new Error('no hotspot');
    const blank = updateHotspot(tour, 'main-room', first.id, (hotspot) => ({
      ...hotspot,
      label: { es: '', en: ' ' },
    }));
    expect(editorIssues(blank).map((issue) => issue.key)).toContain('emptyLabel');
  });
});
