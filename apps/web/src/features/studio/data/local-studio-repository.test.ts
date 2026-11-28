import { tourDocumentSchema } from '@umbral/schema';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEMO_USER,
  createLocalStudioRepository,
  memoryStorage,
  seedState,
} from './local-studio-repository';
import type { StudioRepository } from './studio-repository';
import { PermissionError } from './studio-repository';

let repo: StudioRepository;
const LUMEN = 'tenant-casa-lumen';
const MUSEO = 'tenant-museo-arcilla';

beforeEach(async () => {
  repo = createLocalStudioRepository(memoryStorage(), () => new Date('2026-11-28T10:00:00Z'));
  await repo.signInDemo();
});

describe('local studio repository', () => {
  it('signs the demo editor into both clients with different roles', async () => {
    const session = await repo.getSession();
    expect(session?.memberships.map((entry) => [entry.tenant.slug, entry.role])).toEqual([
      ['casa-lumen', 'owner'],
      ['museo-arcilla', 'editor'],
    ]);
  });

  it('refuses everything once signed out', async () => {
    await repo.signOut();
    await expect(repo.listTours(LUMEN)).rejects.toBeInstanceOf(PermissionError);
  });

  it('publishes a new immutable version and serves it to visitors', async () => {
    const summary = await repo.getTour(LUMEN, 'tour-casa-lumen-showroom');
    if (!summary) throw new Error('missing tour');
    const tour = structuredClone(summary.tour);
    tour.title.es = 'Showroom renovado';
    await repo.saveTour(tour);

    expect((await repo.getPublished('casa-lumen', 'showroom'))?.tour.title.es).toBe(
      'Showroom Casa Lumen',
    );
    const version = await repo.publish(LUMEN, tour.id);
    expect(version).toBe(2);
    const published = await repo.getPublished('casa-lumen', 'showroom');
    expect(tourDocumentSchema.safeParse(published).success).toBe(true);
    expect(published?.tour.title.es).toBe('Showroom renovado');

    await repo.rollback(LUMEN, tour.id, 1);
    expect((await repo.getPublished('casa-lumen', 'showroom'))?.tour.title.es).toBe(
      'Showroom Casa Lumen',
    );
    expect(
      (await repo.listVersions(LUMEN, tour.id)).map((entry) => [entry.version, entry.isLive]),
    ).toEqual([
      [2, false],
      [1, true],
    ]);
  });

  it('keeps unapproved products out of published documents', async () => {
    await repo.publish(LUMEN, 'tour-casa-lumen-showroom');
    const published = await repo.getPublished('casa-lumen', 'showroom');
    expect(published?.products.some((product) => product.id === 'cl-escritorio-borrador')).toBe(
      false,
    );
  });

  it('lets an editor edit content but not manage the team', async () => {
    const products = await repo.listProducts(MUSEO);
    const first = products[0];
    if (!first) throw new Error('no products');
    await repo.saveProduct({ ...first, category: 'collection-updated' });
    await expect(repo.invite(MUSEO, 'new@museo.example', 'editor')).rejects.toThrow('owner');
  });

  it('lets an owner invite people and protects the last owner', async () => {
    const invitation = await repo.invite(LUMEN, 'Nuevo@CasaLumen.example ', 'editor');
    expect(invitation.email).toBe('nuevo@casalumen.example');
    expect(await repo.listInvitations(LUMEN)).toHaveLength(1);
    await expect(repo.removeMember(LUMEN, 'demo-editor')).rejects.toThrow('at least one owner');
  });

  it('never mixes catalogs between clients', async () => {
    const products = await repo.listProducts(LUMEN);
    expect(products.every((product) => product.tenantId === LUMEN)).toBe(true);
    const museoProduct = (await repo.listProducts(MUSEO))[0];
    if (!museoProduct) throw new Error('no products');
    await expect(repo.saveProduct({ ...museoProduct, tenantId: LUMEN })).rejects.toThrow(
      'another client',
    );
  });

  it('restores the demo content on reset', async () => {
    await repo.deleteProduct(LUMEN, 'cl-sofa-lino');
    await repo.resetDemo();
    expect((await repo.listProducts(LUMEN)).some((product) => product.id === 'cl-sofa-lino')).toBe(
      true,
    );
    expect(await repo.getSession()).not.toBeNull();
  });

  it('refreshes a saved copy made from older demo content and keeps the session', async () => {
    const outdated = seedState('2026-11-01T00:00:00Z');
    outdated.sessionUserId = DEMO_USER.id;
    outdated.seed = 'older-demo-content';
    outdated.avatars = outdated.avatars.map(({ portrait: _portrait, ...avatar }) => avatar);
    outdated.versions = outdated.versions.map((entry) => ({
      ...entry,
      document: {
        ...entry.document,
        avatars: entry.document.avatars.map(({ portrait: _portrait, ...avatar }) => avatar),
      },
    }));
    const upgraded = createLocalStudioRepository(memoryStorage(outdated));

    const published = await upgraded.getPublished('casa-lumen', 'showroom');
    expect(published?.avatars.every((avatar) => avatar.portrait !== undefined)).toBe(true);
    expect(await upgraded.getSession()).not.toBeNull();
  });

  it('keeps local edits while the demo content is unchanged', async () => {
    const storage = memoryStorage();
    const first = createLocalStudioRepository(storage);
    await first.signInDemo();
    await first.deleteProduct(LUMEN, 'cl-sofa-lino');

    const reopened = createLocalStudioRepository(storage);
    expect(
      (await reopened.listProducts(LUMEN)).some((product) => product.id === 'cl-sofa-lino'),
    ).toBe(false);
  });
});
