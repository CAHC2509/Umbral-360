import type { Avatar, Product, Role, Tenant, Tour, TourDocument } from '@umbral/schema';
import {
  avatarSchema,
  productSchema,
  tenantSchema,
  tourDocumentSchema,
  tourSchema,
} from '@umbral/schema';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  Invitation,
  Member,
  Membership,
  StudioRepository,
  StudioSession,
  TourSummary,
} from './studio-repository';
import { PermissionError } from './studio-repository';
import type { UsageRecord } from './usage';

export type DemoCredentials = { email: string; password: string };

type TenantRow = { id: string; slug: string; name: string; brand: unknown; default_locale: string };
type TourRow = {
  id: string;
  tenant_id: string;
  slug: string;
  draft: Record<string, unknown>;
  published_version: number | null;
  updated_at: string;
};
type ProductRow = {
  id: string;
  tenant_id: string;
  sku: string;
  name: unknown;
  category: string;
  summary: unknown;
  specs: unknown;
  price_cents: number | null;
  currency: string;
  approved: boolean;
};
type AvatarRow = { id: string; tenant_id: string; data: Record<string, unknown> };
type UsageRow = {
  tenant_id: string;
  created_at: string;
  provider: string;
  model: string;
  input_units: number;
  output_units: number;
  latency_ms: number;
  first_token_ms: number | null;
  cost_usd: number | string;
  missing_info: boolean;
};

export function rowToTenant(row: TenantRow): Tenant {
  return tenantSchema.parse({
    id: row.id,
    slug: row.slug,
    name: row.name,
    brand: row.brand,
    defaultLocale: row.default_locale,
  });
}

export function rowToTour(row: TourRow): Tour {
  return tourSchema.parse({ ...row.draft, id: row.id, tenantId: row.tenant_id, slug: row.slug });
}

export function tourToDraft(tour: Tour): Record<string, unknown> {
  const { id: _id, tenantId: _tenant, slug: _slug, ...draft } = tour;
  return draft;
}

export function rowToProduct(row: ProductRow): Product {
  return productSchema.parse({
    id: row.id,
    tenantId: row.tenant_id,
    sku: row.sku,
    name: row.name,
    category: row.category,
    summary: row.summary,
    specs: row.specs,
    priceCents: row.price_cents,
    currency: row.currency,
    approved: row.approved,
  });
}

export function productToRow(product: Product): ProductRow {
  return {
    id: product.id,
    tenant_id: product.tenantId,
    sku: product.sku,
    name: product.name,
    category: product.category,
    summary: product.summary,
    specs: product.specs,
    price_cents: product.priceCents,
    currency: product.currency,
    approved: product.approved,
  };
}

export function rowToAvatar(row: AvatarRow): Avatar {
  return avatarSchema.parse({ ...row.data, id: row.id, tenantId: row.tenant_id });
}

export function rowToUsage(row: UsageRow): UsageRecord {
  return {
    tenantId: row.tenant_id,
    at: row.created_at,
    provider: row.provider,
    model: row.model,
    inputTokens: row.input_units,
    outputTokens: row.output_units,
    latencyMs: row.latency_ms,
    firstTokenMs: row.first_token_ms ?? row.latency_ms,
    costUsd: Number(row.cost_usd),
    missingInfo: row.missing_info,
    sample: false,
  };
}

function check(result: {
  data: unknown;
  error: { message: string; code?: string } | null;
}): unknown {
  if (result.error) {
    if (
      result.error.code === '42501' ||
      /row-level security|permission/i.test(result.error.message)
    ) {
      throw new PermissionError(result.error.message);
    }
    throw new Error(result.error.message);
  }
  if (result.data === null) throw new Error('Empty response from Supabase');
  return result.data;
}

const TOUR_COLUMNS = 'id, tenant_id, slug, draft, published_version, updated_at';

export type StudioSupabaseClient = SupabaseClient;

export function createSupabaseStudioRepository(
  client: StudioSupabaseClient,
  demo: DemoCredentials | null,
): StudioRepository {
  async function currentUser(): Promise<{ id: string; email: string } | null> {
    const { data } = await client.auth.getUser();
    return data.user ? { id: data.user.id, email: data.user.email ?? '' } : null;
  }

  async function session(): Promise<StudioSession | null> {
    const user = await currentUser();
    if (!user) return null;
    const rows = check(
      await client
        .from('memberships')
        .select('role, tenants(id, slug, name, brand, default_locale)')
        .eq('user_id', user.id),
    ) as { role: Role; tenants: TenantRow | null }[];
    const memberships: Membership[] = rows.flatMap((row) =>
      row.tenants ? [{ tenant: rowToTenant(row.tenants), role: row.role }] : [],
    );
    return { userId: user.id, email: user.email, displayName: user.email, memberships };
  }

  return {
    mode: 'supabase',

    getSession: session,

    async signInDemo() {
      if (!demo) throw new PermissionError('The demo account is not configured.');
      const { error } = await client.auth.signInWithPassword(demo);
      if (error) throw new PermissionError(error.message);
      const current = await session();
      if (!current) throw new PermissionError('Demo sign-in failed.');
      return current;
    },

    async signInWithEmail(email) {
      const { error } = await client.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: `${window.location.origin}/studio` },
      });
      if (error) throw new Error(error.message);
    },

    async signOut() {
      await client.auth.signOut();
    },

    async listTours(tenantId) {
      const rows = check(
        await client
          .from('tours')
          .select(TOUR_COLUMNS)
          .eq('tenant_id', tenantId)
          .order('updated_at', { ascending: false }),
      ) as TourRow[];
      return rows.map((row) => ({
        tour: rowToTour(row),
        publishedVersion: row.published_version,
        updatedAt: row.updated_at,
      }));
    },

    async getTour(tenantId, tourId): Promise<TourSummary | null> {
      const { data, error } = await client
        .from('tours')
        .select(TOUR_COLUMNS)
        .eq('tenant_id', tenantId)
        .eq('id', tourId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      const row: TourRow | null = data;
      return row
        ? {
            tour: rowToTour(row),
            publishedVersion: row.published_version,
            updatedAt: row.updated_at,
          }
        : null;
    },

    async saveTour(tour) {
      const parsed = tourSchema.parse(tour);
      const updated = check(
        await client
          .from('tours')
          .update({ draft: tourToDraft(parsed) })
          .eq('id', parsed.id)
          .eq('tenant_id', parsed.tenantId)
          .select('id'),
      ) as { id: string }[];
      if (updated.length === 0)
        throw new PermissionError('This tour cannot be edited with your role.');
    },

    async createTour(tenantId, slug, title) {
      const avatars = check(
        await client.from('avatars').select('id').eq('tenant_id', tenantId),
      ) as { id: string }[];
      const draft = {
        title,
        description: { es: '', en: '' },
        startSceneId: 'escena-1',
        avatarIds: avatars.map((avatar) => avatar.id),
        scenes: [
          {
            id: 'escena-1',
            name: { es: 'Escena 1', en: 'Scene 1' },
            description: { es: '', en: '' },
            panorama: { type: 'equirect', url: '/tours/casa-lumen/main-room/preview.webp' },
            initialView: { yaw: 0, pitch: 0, fov: 80 },
            hotspots: [],
          },
        ],
      };
      const row = check(
        await client
          .from('tours')
          .insert({ tenant_id: tenantId, slug, draft })
          .select(TOUR_COLUMNS)
          .single(),
      ) as TourRow;
      return rowToTour(row);
    },

    async listProducts(tenantId) {
      const rows = check(
        await client.from('products').select('*').eq('tenant_id', tenantId).order('sku'),
      ) as ProductRow[];
      return rows.map(rowToProduct);
    },

    async saveProduct(product) {
      check(
        await client
          .from('products')
          .upsert(productToRow(productSchema.parse(product)))
          .select('id'),
      );
    },

    async deleteProduct(tenantId, productId) {
      check(
        await client
          .from('products')
          .delete()
          .eq('tenant_id', tenantId)
          .eq('id', productId)
          .select('id'),
      );
    },

    async listAvatars(tenantId) {
      const rows = check(
        await client.from('avatars').select('id, tenant_id, data').eq('tenant_id', tenantId),
      ) as AvatarRow[];
      return rows.map(rowToAvatar);
    },

    async saveAvatar(avatar) {
      const { id, tenantId, ...data } = avatarSchema.parse(avatar);
      check(await client.from('avatars').upsert({ id, tenant_id: tenantId, data }).select('id'));
    },

    async publish(_tenantId, tourId) {
      return check(await client.rpc('publish_tour', { target_tour: tourId })) as number;
    },

    async listVersions(_tenantId, tourId) {
      const tour = check(
        await client.from('tours').select('published_version').eq('id', tourId).single(),
      ) as { published_version: number | null };
      const rows = check(
        await client
          .from('tour_versions')
          .select('version, published_at')
          .eq('tour_id', tourId)
          .order('version', { ascending: false }),
      ) as { version: number; published_at: string }[];
      return rows.map((row) => ({
        version: row.version,
        publishedAt: row.published_at,
        isLive: row.version === tour.published_version,
      }));
    },

    async rollback(_tenantId, tourId, version) {
      const { error } = await client.rpc('rollback_tour', {
        target_tour: tourId,
        target_version: version,
      });
      if (error) throw new PermissionError(error.message);
    },

    async getPublished(tenantSlug, tourSlug): Promise<TourDocument | null> {
      const result = await client.rpc('published_tour', {
        tenant_slug: tenantSlug,
        tour_slug: tourSlug,
      });
      if (result.error) throw new Error(result.error.message);
      const data: unknown = result.data;
      return data ? tourDocumentSchema.parse(data) : null;
    },

    async listMembers(tenantId): Promise<Member[]> {
      const rows = check(
        await client.from('memberships').select('user_id, role, email').eq('tenant_id', tenantId),
      ) as { user_id: string; role: Role; email: string | null }[];
      return rows.map((row) => ({
        userId: row.user_id,
        email: row.email ?? row.user_id,
        role: row.role,
      }));
    },

    async listInvitations(tenantId): Promise<Invitation[]> {
      const rows = check(
        await client
          .from('invitations')
          .select('id, email, role, token, created_at')
          .eq('tenant_id', tenantId)
          .is('accepted_at', null),
      ) as { id: string; email: string; role: Role; token: string; created_at: string }[];
      return rows.map((row) => ({
        id: row.id,
        email: row.email,
        role: row.role,
        token: row.token,
        createdAt: row.created_at,
      }));
    },

    async invite(tenantId, email, role) {
      const user = await currentUser();
      if (!user) throw new PermissionError('Sign in first.');
      const row = check(
        await client
          .from('invitations')
          .insert({
            tenant_id: tenantId,
            email: email.trim().toLowerCase(),
            role,
            invited_by: user.id,
          })
          .select('id, email, role, token, created_at')
          .single(),
      ) as { id: string; email: string; role: Role; token: string; created_at: string };
      return {
        id: row.id,
        email: row.email,
        role: row.role,
        token: row.token,
        createdAt: row.created_at,
      };
    },

    async removeMember(tenantId, userId) {
      const { error } = await client
        .from('memberships')
        .delete()
        .eq('tenant_id', tenantId)
        .eq('user_id', userId);
      if (error) throw new PermissionError(error.message);
    },

    async listUsage(tenantId) {
      const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
      const rows = check(
        await client
          .from('usage_events')
          .select('*')
          .eq('tenant_id', tenantId)
          .gte('created_at', since)
          .limit(5_000),
      ) as UsageRow[];
      return rows.map(rowToUsage);
    },

    recordUsage: () => Promise.resolve(),

    async saveTiles(folder, files) {
      const bucket = client.storage.from('tours');
      for (const [path, blob] of files) {
        const { error } = await bucket.upload(`${folder}/${path}`, blob, {
          upsert: true,
          contentType: blob.type || 'image/webp',
        });
        if (error) throw new PermissionError(error.message);
      }
      return bucket.getPublicUrl(folder).data.publicUrl;
    },

    resetDemo: () =>
      Promise.reject(new PermissionError('The shared demo is restored automatically every night.')),
  };
}
