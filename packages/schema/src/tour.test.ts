import { describe, expect, it } from 'vitest';
import { findUnreachableScenes, hotspotSchema, tourSchema, validateTourGraph } from './tour';
import type { Tour } from './tour';

const text = (value: string) => ({ es: value, en: value });

function makeTour(overrides: Partial<Tour> = {}): Tour {
  return {
    id: 'tour-1',
    tenantId: 'tenant-1',
    slug: 'showroom',
    title: text('Showroom'),
    description: text(''),
    startSceneId: 'a',
    avatarIds: [],
    scenes: [
      {
        id: 'a',
        name: text('A'),
        description: text(''),
        panorama: { type: 'equirect', url: '/a.jpg' },
        initialView: { yaw: 0, pitch: 0, fov: 75 },
        hotspots: [
          {
            id: 'h1',
            type: 'scene-link',
            yaw: 10,
            pitch: -20,
            label: text('B'),
            targetSceneId: 'b',
          },
        ],
      },
      {
        id: 'b',
        name: text('B'),
        description: text(''),
        panorama: { type: 'equirect', url: '/b.jpg' },
        initialView: { yaw: 0, pitch: 0, fov: 75 },
        hotspots: [],
      },
    ],
    ...overrides,
  };
}

describe('tourSchema', () => {
  it('accepts a well formed tour', () => {
    expect(tourSchema.safeParse(makeTour()).success).toBe(true);
  });

  it('rejects hotspots outside the sphere', () => {
    const result = hotspotSchema.safeParse({
      id: 'x',
      type: 'info',
      yaw: 200,
      pitch: 0,
      label: text('x'),
      body: text('x'),
    });
    expect(result.success).toBe(false);
  });
});

describe('validateTourGraph', () => {
  it('returns no issues for a consistent graph', () => {
    expect(validateTourGraph(makeTour())).toEqual([]);
  });

  it('reports links to missing scenes and a missing start scene', () => {
    const tour = makeTour({ startSceneId: 'missing' });
    tour.scenes[0]!.hotspots.push({
      id: 'h2',
      type: 'scene-link',
      yaw: 0,
      pitch: 0,
      label: text('?'),
      targetSceneId: 'ghost',
    });
    const messages = validateTourGraph(tour).map((issue) => issue.message);
    expect(messages).toContain('Unknown start scene "missing"');
    expect(messages).toContain('Link to unknown scene "ghost"');
  });

  it('reports duplicated hotspot ids', () => {
    const tour = makeTour();
    const first = tour.scenes[0]!.hotspots[0]!;
    tour.scenes[0]!.hotspots.push({ ...first });
    expect(validateTourGraph(tour)).toHaveLength(1);
  });
});

describe('findUnreachableScenes', () => {
  it('finds scenes that no path reaches from the start', () => {
    const tour = makeTour();
    tour.scenes[0]!.hotspots = [];
    expect(findUnreachableScenes(tour)).toEqual(['b']);
  });

  it('returns nothing when every scene is reachable', () => {
    expect(findUnreachableScenes(makeTour())).toEqual([]);
  });
});
