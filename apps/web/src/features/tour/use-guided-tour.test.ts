import { findDemoTour } from '@umbral/demo-content';
import { describe, expect, it } from 'vitest';
import { planGuidedTour } from './use-guided-tour';

describe('planGuidedTour', () => {
  const doc = findDemoTour('casa-lumen', 'showroom');
  if (!doc) throw new Error('missing demo');

  it('visits every reachable scene starting from the current one', () => {
    const stops = planGuidedTour(doc, 'main-room', 'es');
    const scenes = [...new Set(stops.map((stop) => stop.sceneId))];
    expect(scenes).toEqual(['main-room', 'lounge']);
  });

  it('narrates products and information points but skips navigation and video', () => {
    const stops = planGuidedTour(doc, 'main-room', 'es');
    expect(
      stops.every((stop) => stop.hotspot.type === 'product' || stop.hotspot.type === 'info'),
    ).toBe(true);
    expect(stops[0]?.line).toContain('Sofá Lino');
  });

  it('starts from the scene the visitor is in', () => {
    expect(planGuidedTour(doc, 'lounge', 'en')[0]?.sceneId).toBe('lounge');
  });
});
