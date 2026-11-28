import { findDemoTour } from '@umbral/demo-content';
import type { TourDocument } from '@umbral/schema';
import { tourDocumentSchema } from '@umbral/schema';

export type TourRepository = {
  readonly source: 'demo' | 'supabase';
  getPublished(tenantSlug: string, tourSlug: string): Promise<TourDocument | null>;
};

export function createDemoTourRepository(): TourRepository {
  return {
    source: 'demo',
    getPublished: (tenantSlug, tourSlug) =>
      Promise.resolve(findDemoTour(tenantSlug, tourSlug) ?? null),
  };
}

const CACHE_TTL_MS = 30_000;
const MAX_CACHED_TOURS = 200;

export function createSupabaseTourRepository(
  url: string,
  anonKey: string,
  fetchImpl: typeof fetch = fetch,
): TourRepository {
  const cache = new Map<string, { at: number; doc: TourDocument | null }>();
  return {
    source: 'supabase',
    async getPublished(tenantSlug, tourSlug) {
      const key = `${tenantSlug}/${tourSlug}`;
      const cached = cache.get(key);
      if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.doc;

      const response = await fetchImpl(`${url.replace(/\/$/, '')}/rest/v1/rpc/published_tour`, {
        method: 'POST',
        headers: {
          apikey: anonKey,
          authorization: `Bearer ${anonKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ tenant_slug: tenantSlug, tour_slug: tourSlug }),
      });
      if (!response.ok) throw new Error(`Supabase published_tour failed with ${response.status}`);
      const body: unknown = await response.json();
      const doc = body === null ? null : tourDocumentSchema.parse(body);
      if (cache.size >= MAX_CACHED_TOURS) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
      }
      cache.set(key, { at: Date.now(), doc });
      return doc;
    },
  };
}
