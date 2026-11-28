import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findUnreachableScenes, tourDocumentSchema, validateTourGraph } from '@umbral/schema';
import { describe, expect, it } from 'vitest';
import { demoTourDocuments, findDemoTour } from './index';

const publicDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../apps/web/public',
);

describe.each(demoTourDocuments.map((doc) => [doc.tenant.slug, doc] as const))('%s', (_, doc) => {
  it('matches the published document schema', () => {
    const result = tourDocumentSchema.safeParse(doc);
    expect(result.error?.issues ?? []).toEqual([]);
  });

  it('has a consistent and fully reachable scene graph', () => {
    expect(validateTourGraph(doc.tour)).toEqual([]);
    expect(findUnreachableScenes(doc.tour)).toEqual([]);
  });

  it('links every product hotspot to an approved product of the same tenant', () => {
    const productIds = new Set(doc.products.map((product) => product.id));
    for (const scene of doc.tour.scenes) {
      for (const hotspot of scene.hotspots) {
        if (hotspot.type === 'product') expect(productIds).toContain(hotspot.productId);
      }
    }
    expect(
      doc.products.every((product) => product.approved && product.tenantId === doc.tenant.id),
    ).toBe(true);
  });

  it('offers three avatars to choose from', () => {
    expect(doc.avatars).toHaveLength(3);
  });

  it('ships generated tiles that match each scene panorama', () => {
    for (const scene of doc.tour.scenes) {
      if (scene.panorama.type !== 'tiles') continue;
      const dir = path.join(publicDir, scene.panorama.baseUrl);
      const manifestPath = path.join(dir, 'manifest.json');
      expect(existsSync(manifestPath), manifestPath).toBe(true);
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
        levels: number[];
        tileSize: number;
      };
      expect(manifest.levels).toEqual(scene.panorama.levels);
      expect(manifest.tileSize).toBe(scene.panorama.tileSize);
      expect(existsSync(path.join(publicDir, scene.panorama.previewUrl))).toBe(true);
    }
  });
});

describe('catalog gaps', () => {
  it('keeps unapproved products out of published documents', () => {
    const doc = findDemoTour('casa-lumen', 'showroom');
    expect(doc?.products.some((product) => product.id === 'cl-escritorio-borrador')).toBe(false);
  });

  it('leaves deliberate gaps so the avatar can admit missing information', () => {
    const doc = findDemoTour('casa-lumen', 'showroom');
    const velvet = doc?.products.find((product) => product.id === 'cl-butaca-velvet');
    expect(velvet?.specs.some((spec) => spec.key === 'delivery')).toBe(false);
    const duna = doc?.products.find((product) => product.id === 'cl-sofa-duna');
    expect(duna?.priceCents).toBeNull();
  });
});
