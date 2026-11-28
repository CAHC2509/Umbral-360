import type { Avatar, Product, Tenant, Tour, TourDocument } from '@umbral/schema';
import { casaLumenAvatars, casaLumenProducts, casaLumenTenant, casaLumenTour } from './casa-lumen';
import {
  museoArcillaAvatars,
  museoArcillaProducts,
  museoArcillaTenant,
  museoArcillaTour,
} from './museo-arcilla';

export type TenantBundle = {
  tenant: Tenant;
  tours: Tour[];
  products: Product[];
  avatars: Avatar[];
};

export const DEMO_PUBLISHED_AT = '2026-11-27T12:00:00.000Z';

export const demoTenants: TenantBundle[] = [
  {
    tenant: casaLumenTenant,
    tours: [casaLumenTour],
    products: casaLumenProducts,
    avatars: casaLumenAvatars,
  },
  {
    tenant: museoArcillaTenant,
    tours: [museoArcillaTour],
    products: museoArcillaProducts,
    avatars: museoArcillaAvatars,
  },
];

export function buildTourDocument(
  bundle: Pick<TenantBundle, 'tenant' | 'products' | 'avatars'>,
  tour: Tour,
  version: number,
  publishedAt: string,
): TourDocument {
  const avatarIds = new Set(tour.avatarIds);
  return {
    schemaVersion: 1,
    version,
    publishedAt,
    tenant: bundle.tenant,
    tour,
    products: bundle.products.filter(
      (product) => product.approved && product.tenantId === bundle.tenant.id,
    ),
    avatars: bundle.avatars.filter((avatar) => avatarIds.has(avatar.id)),
  };
}

export const demoTourDocuments: TourDocument[] = demoTenants.flatMap((bundle) =>
  bundle.tours.map((tour) => buildTourDocument(bundle, tour, 1, DEMO_PUBLISHED_AT)),
);

export function findDemoTour(tenantSlug: string, tourSlug: string): TourDocument | undefined {
  return demoTourDocuments.find(
    (doc) => doc.tenant.slug === tenantSlug && doc.tour.slug === tourSlug,
  );
}

export * from './casa-lumen';
export * from './museo-arcilla';
export { equirectPoint, sceneTiles } from './helpers';
