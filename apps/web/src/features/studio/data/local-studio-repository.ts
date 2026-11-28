import { buildTourDocument, demoTenants } from '@umbral/demo-content';
import type { Avatar, Product, Role, Tenant, Tour, TourDocument } from '@umbral/schema';
import { roleAtLeast, tourSchema } from '@umbral/schema';
import { createStore, get, set } from 'idb-keyval';
import type {
  Invitation,
  Member,
  StudioRepository,
  StudioSession,
  TourSummary,
  VersionSummary,
} from './studio-repository';
import { PermissionError } from './studio-repository';
import type { UsageRecord } from './usage';
import { sampleUsage } from './usage';
import { saveLocalTiles } from '../../../lib/local-tiles';

const MAX_USAGE_RECORDS = 2_000;

export const DEMO_USER = {
  id: 'demo-editor',
  email: 'demo@umbral.studio',
  name: 'Editor de demo',
} as const;

type StoredMembership = { tenantId: string; userId: string; email: string; role: Role };
type StoredTour = { tour: Tour; publishedVersion: number | null; updatedAt: string };
type StoredVersion = {
  tourId: string;
  version: number;
  document: TourDocument;
  publishedAt: string;
};

export type LocalState = {
  schema: 1;
  seed: string;
  sessionUserId: string | null;
  tenants: Tenant[];
  memberships: StoredMembership[];
  invitations: (Invitation & { tenantId: string })[];
  products: Product[];
  avatars: Avatar[];
  tours: StoredTour[];
  versions: StoredVersion[];
  usage: UsageRecord[];
};

export type StateStorage = {
  load(): Promise<LocalState | undefined>;
  save(state: LocalState): Promise<void>;
};

const STATE_KEY = 'state';
const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

function fingerprint(text: string): string {
  let hash = FNV_OFFSET;
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), FNV_PRIME);
  }
  return (hash >>> 0).toString(36);
}

const DEMO_CONTENT_SEED = fingerprint(JSON.stringify(demoTenants));

function isCurrent(stored: LocalState | undefined): boolean {
  return stored?.schema === 1 && stored.seed === DEMO_CONTENT_SEED && Array.isArray(stored.usage);
}

export function indexedDbStorage(): StateStorage {
  const store = createStore('umbral-studio', 'state');
  return {
    load: () => get<LocalState>(STATE_KEY, store),
    save: (state) => set(STATE_KEY, state, store),
  };
}

export function memoryStorage(initial?: LocalState): StateStorage {
  let current = initial ? structuredClone(initial) : undefined;
  return {
    load: () => Promise.resolve(current ? structuredClone(current) : undefined),
    save: (state) => {
      current = structuredClone(state);
      return Promise.resolve();
    },
  };
}

export function seedState(now = new Date().toISOString()): LocalState {
  const memberships: StoredMembership[] = [
    { tenantId: 'tenant-casa-lumen', userId: DEMO_USER.id, email: DEMO_USER.email, role: 'owner' },
    {
      tenantId: 'tenant-casa-lumen',
      userId: 'lumen-ana',
      email: 'ana@casalumen.example',
      role: 'editor',
    },
    {
      tenantId: 'tenant-museo-arcilla',
      userId: DEMO_USER.id,
      email: DEMO_USER.email,
      role: 'editor',
    },
    {
      tenantId: 'tenant-museo-arcilla',
      userId: 'museo-ruth',
      email: 'ruth@museoarcilla.example',
      role: 'owner',
    },
  ];
  return {
    schema: 1,
    seed: DEMO_CONTENT_SEED,
    sessionUserId: null,
    tenants: demoTenants.map((bundle) => bundle.tenant),
    memberships,
    invitations: [],
    products: demoTenants.flatMap((bundle) => bundle.products),
    avatars: demoTenants.flatMap((bundle) => bundle.avatars),
    tours: demoTenants.flatMap((bundle) =>
      bundle.tours.map((tour) => ({ tour, publishedVersion: 1, updatedAt: now })),
    ),
    versions: demoTenants.flatMap((bundle) =>
      bundle.tours.map((tour) => ({
        tourId: tour.id,
        version: 1,
        document: buildTourDocument(bundle, tour, 1, now),
        publishedAt: now,
      })),
    ),
    usage: demoTenants.flatMap((bundle, index) =>
      sampleUsage(bundle.tenant.id, 1_000 + index, new Date(now)),
    ),
  };
}

export function createLocalStudioRepository(
  storage: StateStorage = indexedDbStorage(),
  clock: () => Date = () => new Date(),
): StudioRepository {
  let cache: LocalState | null = null;

  async function load(): Promise<LocalState> {
    if (cache) return cache;
    const stored = await storage.load();
    if (stored && isCurrent(stored)) {
      cache = stored;
      return cache;
    }
    cache = { ...seedState(clock().toISOString()), sessionUserId: stored?.sessionUserId ?? null };
    return cache;
  }

  async function update<T>(work: (state: LocalState) => T): Promise<T> {
    const state = await load();
    const result = work(state);
    await storage.save(state);
    return result;
  }

  function requireRole(state: LocalState, tenantId: string, minimum: Role): void {
    const membership = state.memberships.find(
      (entry) => entry.tenantId === tenantId && entry.userId === state.sessionUserId,
    );
    if (!membership || !roleAtLeast(membership.role, minimum)) {
      throw new PermissionError(`This action needs the ${minimum} role in this client.`);
    }
  }

  function session(state: LocalState): StudioSession | null {
    if (!state.sessionUserId) return null;
    const memberships = state.memberships
      .filter((entry) => entry.userId === state.sessionUserId)
      .flatMap((entry) => {
        const tenant = state.tenants.find((candidate) => candidate.id === entry.tenantId);
        return tenant ? [{ tenant, role: entry.role }] : [];
      });
    return {
      userId: DEMO_USER.id,
      email: DEMO_USER.email,
      displayName: DEMO_USER.name,
      memberships,
    };
  }

  function findTour(state: LocalState, tenantId: string, tourId: string): StoredTour {
    const stored = state.tours.find(
      (entry) => entry.tour.id === tourId && entry.tour.tenantId === tenantId,
    );
    if (!stored) throw new PermissionError('Tour not found in this client.');
    return stored;
  }

  return {
    mode: 'local',

    async getSession() {
      return session(await load());
    },

    signInDemo: () =>
      update((state) => {
        state.sessionUserId = DEMO_USER.id;
        const current = session(state);
        if (!current) throw new Error('Demo user has no session');
        return current;
      }),

    signOut: () =>
      update((state) => {
        state.sessionUserId = null;
      }),

    async listTours(tenantId) {
      const state = await load();
      requireRole(state, tenantId, 'viewer');
      return state.tours
        .filter((entry) => entry.tour.tenantId === tenantId)
        .map((entry) => structuredClone(entry));
    },

    async getTour(tenantId, tourId): Promise<TourSummary | null> {
      const state = await load();
      requireRole(state, tenantId, 'viewer');
      const stored = state.tours.find(
        (entry) => entry.tour.id === tourId && entry.tour.tenantId === tenantId,
      );
      return stored ? structuredClone(stored) : null;
    },

    saveTour: (tour) =>
      update((state) => {
        requireRole(state, tour.tenantId, 'editor');
        const parsed = tourSchema.parse(tour);
        const stored = findTour(state, tour.tenantId, tour.id);
        stored.tour = parsed;
        stored.updatedAt = clock().toISOString();
      }),

    createTour: (tenantId, slug, title) =>
      update((state) => {
        requireRole(state, tenantId, 'editor');
        if (
          state.tours.some((entry) => entry.tour.tenantId === tenantId && entry.tour.slug === slug)
        ) {
          throw new PermissionError('A tour with this address already exists.');
        }
        const tenantAvatars = state.avatars
          .filter((avatar) => avatar.tenantId === tenantId)
          .map((avatar) => avatar.id);
        const sceneId = 'escena-1';
        const tour: Tour = {
          id: `tour-${crypto.randomUUID()}`,
          tenantId,
          slug,
          title,
          description: { es: '', en: '' },
          startSceneId: sceneId,
          avatarIds: tenantAvatars,
          scenes: [
            {
              id: sceneId,
              name: { es: 'Escena 1', en: 'Scene 1' },
              description: { es: '', en: '' },
              panorama: { type: 'equirect', url: '/tours/casa-lumen/main-room/preview.webp' },
              initialView: { yaw: 0, pitch: 0, fov: 80 },
              hotspots: [],
            },
          ],
        };
        state.tours.push({ tour, publishedVersion: null, updatedAt: clock().toISOString() });
        return structuredClone(tour);
      }),

    async listProducts(tenantId) {
      const state = await load();
      requireRole(state, tenantId, 'viewer');
      return structuredClone(state.products.filter((product) => product.tenantId === tenantId));
    },

    saveProduct: (product) =>
      update((state) => {
        requireRole(state, product.tenantId, 'editor');
        const index = state.products.findIndex((candidate) => candidate.id === product.id);
        if (index >= 0 && state.products[index]?.tenantId !== product.tenantId)
          throw new PermissionError('Product belongs to another client.');
        if (index >= 0) state.products[index] = structuredClone(product);
        else state.products.push(structuredClone(product));
      }),

    deleteProduct: (tenantId, productId) =>
      update((state) => {
        requireRole(state, tenantId, 'editor');
        state.products = state.products.filter(
          (product) => !(product.id === productId && product.tenantId === tenantId),
        );
      }),

    async listAvatars(tenantId) {
      const state = await load();
      requireRole(state, tenantId, 'viewer');
      return structuredClone(state.avatars.filter((avatar) => avatar.tenantId === tenantId));
    },

    saveAvatar: (avatar) =>
      update((state) => {
        requireRole(state, avatar.tenantId, 'editor');
        const index = state.avatars.findIndex(
          (candidate) => candidate.id === avatar.id && candidate.tenantId === avatar.tenantId,
        );
        if (index >= 0) state.avatars[index] = structuredClone(avatar);
        else state.avatars.push(structuredClone(avatar));
      }),

    publish: (tenantId, tourId) =>
      update((state) => {
        requireRole(state, tenantId, 'editor');
        const stored = findTour(state, tenantId, tourId);
        const tenant = state.tenants.find((candidate) => candidate.id === tenantId);
        if (!tenant) throw new PermissionError('Unknown client.');
        const version =
          Math.max(
            0,
            ...state.versions
              .filter((entry) => entry.tourId === tourId)
              .map((entry) => entry.version),
          ) + 1;
        const publishedAt = clock().toISOString();
        const document = buildTourDocument(
          {
            tenant,
            products: state.products.filter((product) => product.tenantId === tenantId),
            avatars: state.avatars.filter((avatar) => avatar.tenantId === tenantId),
          },
          stored.tour,
          version,
          publishedAt,
        );
        state.versions.push({ tourId, version, document, publishedAt });
        stored.publishedVersion = version;
        return version;
      }),

    async listVersions(tenantId, tourId): Promise<VersionSummary[]> {
      const state = await load();
      requireRole(state, tenantId, 'viewer');
      const live = findTour(state, tenantId, tourId).publishedVersion;
      return state.versions
        .filter((entry) => entry.tourId === tourId)
        .sort((a, b) => b.version - a.version)
        .map((entry) => ({
          version: entry.version,
          publishedAt: entry.publishedAt,
          isLive: entry.version === live,
        }));
    },

    rollback: (tenantId, tourId, version) =>
      update((state) => {
        requireRole(state, tenantId, 'editor');
        const stored = findTour(state, tenantId, tourId);
        if (!state.versions.some((entry) => entry.tourId === tourId && entry.version === version)) {
          throw new PermissionError(`Version ${version} does not exist.`);
        }
        stored.publishedVersion = version;
      }),

    async getPublished(tenantSlug, tourSlug) {
      const state = await load();
      const tenant = state.tenants.find((candidate) => candidate.slug === tenantSlug);
      const stored = state.tours.find(
        (entry) => entry.tour.tenantId === tenant?.id && entry.tour.slug === tourSlug,
      );
      if (!stored?.publishedVersion) return null;
      const version = state.versions.find(
        (entry) => entry.tourId === stored.tour.id && entry.version === stored.publishedVersion,
      );
      return version ? structuredClone(version.document) : null;
    },

    async listMembers(tenantId): Promise<Member[]> {
      const state = await load();
      requireRole(state, tenantId, 'viewer');
      return state.memberships
        .filter((entry) => entry.tenantId === tenantId)
        .map((entry) => ({ userId: entry.userId, email: entry.email, role: entry.role }));
    },

    async listInvitations(tenantId) {
      const state = await load();
      requireRole(state, tenantId, 'owner');
      return state.invitations
        .filter((entry) => entry.tenantId === tenantId)
        .map(({ tenantId: _tenant, ...rest }) => rest);
    },

    invite: (tenantId, email, role) =>
      update((state) => {
        requireRole(state, tenantId, 'owner');
        const invitation = {
          id: crypto.randomUUID(),
          tenantId,
          email: email.trim().toLowerCase(),
          role,
          token: crypto.randomUUID().replaceAll('-', ''),
          createdAt: clock().toISOString(),
        };
        state.invitations.push(invitation);
        const { tenantId: _tenant, ...rest } = invitation;
        return rest;
      }),

    removeMember: (tenantId, userId) =>
      update((state) => {
        requireRole(state, tenantId, 'owner');
        const owners = state.memberships.filter(
          (entry) => entry.tenantId === tenantId && entry.role === 'owner',
        );
        if (owners.length === 1 && owners[0]?.userId === userId)
          throw new PermissionError('A client needs at least one owner.');
        state.memberships = state.memberships.filter(
          (entry) => !(entry.tenantId === tenantId && entry.userId === userId),
        );
      }),

    async listUsage(tenantId) {
      const state = await load();
      requireRole(state, tenantId, 'viewer');
      return state.usage.filter((entry) => entry.tenantId === tenantId);
    },

    recordUsage: (entry) =>
      update((state) => {
        state.usage = [...state.usage, { ...entry, sample: false }].slice(-MAX_USAGE_RECORDS);
      }),

    saveTiles: (folder, files) => saveLocalTiles(folder, files),

    resetDemo: () =>
      update((state) => {
        const fresh = seedState(clock().toISOString());
        Object.assign(state, fresh, { sessionUserId: state.sessionUserId });
      }),
  };
}
