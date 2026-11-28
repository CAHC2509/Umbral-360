import type { PGlite } from '@electric-sql/pglite';
import { tourDocumentSchema } from '@umbral/schema';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Actor } from './database';
import { USERS, as, createDatabase } from './database';

let db: PGlite;

const owner: Actor = { role: 'authenticated', userId: USERS.lumenOwner };
const viewer: Actor = { role: 'authenticated', userId: USERS.lumenViewer };
const museoEditor: Actor = { role: 'authenticated', userId: USERS.museoEditor };
const outsider: Actor = { role: 'authenticated', userId: USERS.outsider };
const anon: Actor = { role: 'anon' };

async function rows<T>(actor: Actor, sql: string, params: unknown[] = []): Promise<T[]> {
  return as(db, actor, async () => (await db.query<T>(sql, params)).rows);
}

async function fails(actor: Actor, sql: string, params: unknown[] = []): Promise<string> {
  try {
    await rows(actor, sql, params);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error(`Expected the statement to fail: ${sql}`);
}

beforeAll(async () => {
  db = await createDatabase();
}, 60_000);

describe('tenant isolation', () => {
  it('shows each member only the products of their own tenant', async () => {
    const lumen = await rows<{ tenant_id: string }>(owner, 'select tenant_id from public.products');
    const museo = await rows<{ tenant_id: string }>(
      museoEditor,
      'select tenant_id from public.products',
    );
    expect(lumen.length).toBeGreaterThan(0);
    expect(new Set(lumen.map((row) => row.tenant_id))).toEqual(new Set(['tenant-casa-lumen']));
    expect(new Set(museo.map((row) => row.tenant_id))).toEqual(new Set(['tenant-museo-arcilla']));
  });

  it('hides every tenant from a signed-in user without memberships', async () => {
    expect(await rows(outsider, 'select id from public.tenants')).toEqual([]);
    expect(await rows(outsider, 'select id from public.tours')).toEqual([]);
  });

  it('silently ignores updates to another tenant', async () => {
    const changed = await rows(
      owner,
      `update public.products set category = 'hacked' where tenant_id = 'tenant-museo-arcilla' returning id`,
    );
    expect(changed).toEqual([]);
  });

  it('rejects inserting rows into another tenant', async () => {
    const message = await fails(
      owner,
      `insert into public.products (tenant_id, sku, name, category, summary) values ('tenant-museo-arcilla', 'X', '{}', 'x', '{}')`,
    );
    expect(message).toMatch(/row-level security/);
  });

  it('prevents users from granting themselves access to another tenant', async () => {
    const message = await fails(
      owner,
      `insert into public.memberships (tenant_id, user_id, role) values ('tenant-museo-arcilla', $1, 'owner')`,
      [USERS.lumenOwner],
    );
    expect(message).toMatch(/row-level security/);
  });
});

describe('roles', () => {
  it('lets viewers read but not edit', async () => {
    expect((await rows(viewer, 'select id from public.tours')).length).toBe(1);
    const changed = await rows(viewer, `update public.tours set slug = 'renamed' returning id`);
    expect(changed).toEqual([]);
  });

  it('lets editors change their own catalog', async () => {
    const changed = await rows<{ id: string }>(
      museoEditor,
      `update public.products set category = 'collection' where id = 'ma-rueca' returning id`,
    );
    expect(changed.map((row) => row.id)).toEqual(['ma-rueca']);
  });

  it('lets only owners manage memberships', async () => {
    const added = await rows(
      owner,
      `insert into public.memberships (tenant_id, user_id, role) values ('tenant-casa-lumen', $1, 'editor') returning user_id`,
      [USERS.outsider],
    );
    expect(added).toHaveLength(1);
    const message = await fails(
      museoEditor,
      `insert into public.memberships (tenant_id, user_id, role) values ('tenant-museo-arcilla', $1, 'editor')`,
      [USERS.outsider],
    );
    expect(message).toMatch(/row-level security/);
    await rows(owner, `delete from public.memberships where user_id = $1`, [USERS.outsider]);
  });
});

describe('publishing', () => {
  it('serves published documents to anonymous visitors', async () => {
    const [row] = await rows<{ doc: unknown }>(
      anon,
      `select public.published_tour('casa-lumen', 'showroom') as doc`,
    );
    const parsed = tourDocumentSchema.safeParse(row?.doc);
    expect(parsed.error?.issues ?? []).toEqual([]);
    expect(parsed.data?.products.some((product) => product.id === 'cl-escritorio-borrador')).toBe(
      false,
    );
  });

  it('hides drafts, catalog tables and usage from anonymous visitors', async () => {
    expect(await fails(anon, 'select id from public.tours')).toMatch(/permission denied/);
    expect(await fails(anon, 'select id from public.products')).toMatch(/permission denied/);
    expect(await fails(anon, 'select id from public.usage_events')).toMatch(/permission denied/);
  });

  it('lets an editor publish a new version of their tour only', async () => {
    const [published] = await rows<{ version: number }>(
      museoEditor,
      `select public.publish_tour('tour-museo-arcilla-salas') as version`,
    );
    expect(published?.version).toBe(2);
    const message = await fails(
      museoEditor,
      `select public.publish_tour('tour-casa-lumen-showroom')`,
    );
    expect(message).toMatch(/Not allowed/);
  });

  it('only exposes the currently published version to the public', async () => {
    const visible = await rows<{ version: number }>(
      anon,
      `select version from public.tour_versions where tour_id = 'tour-museo-arcilla-salas'`,
    );
    expect(visible.map((row) => row.version)).toEqual([2]);
    await rows(museoEditor, `select public.rollback_tour('tour-museo-arcilla-salas', 1)`);
    const afterRollback = await rows<{ version: number }>(
      anon,
      `select version from public.tour_versions where tour_id = 'tour-museo-arcilla-salas'`,
    );
    expect(afterRollback.map((row) => row.version)).toEqual([1]);
  });

  it('stops serving a tour once it is unpublished', async () => {
    await rows(museoEditor, `select public.unpublish_tour('tour-museo-arcilla-salas')`);
    const [row] = await rows<{ doc: unknown }>(
      anon,
      `select public.published_tour('museo-arcilla', 'galleries') as doc`,
    );
    expect(row?.doc).toBeNull();
    await rows(museoEditor, `select public.rollback_tour('tour-museo-arcilla-salas', 1)`);
  });
});

describe('memberships and storage', () => {
  it('never removes the last owner of a client', async () => {
    const message = await fails(
      owner,
      `delete from public.memberships where tenant_id = 'tenant-casa-lumen' and user_id = $1`,
      [USERS.lumenOwner],
    );
    expect(message).toMatch(/at least one owner/);
  });

  it('still lets the nightly reset delete a whole demo client', async () => {
    await db.exec(`
      insert into public.tenants (id, slug, name, brand, is_demo) values ('tenant-tmp', 'tmp-demo', 'Tmp', '{}', true);
      insert into public.memberships (tenant_id, user_id, role) values ('tenant-tmp', '${USERS.outsider}', 'owner');
    `);
    await db.exec(`delete from public.tenants where id = 'tenant-tmp'`);
    const left = await db.query(`select 1 from public.memberships where tenant_id = 'tenant-tmp'`);
    expect(left.rows).toHaveLength(0);
  });

  it('lets editors upload panoramas only under their own client folder', async () => {
    const own = await rows(
      museoEditor,
      `insert into storage.objects (bucket_id, name) values ('tours', 'museo-arcilla/galleries/escena/0/px/0_0.webp') returning id`,
    );
    expect(own).toHaveLength(1);
    const message = await fails(
      museoEditor,
      `insert into storage.objects (bucket_id, name) values ('tours', 'casa-lumen/showroom/escena/0/px/0_0.webp')`,
    );
    expect(message).toMatch(/row-level security/);
  });

  it('limits the panorama bucket to small images', async () => {
    const result = await db.query<{ file_size_limit: number; allowed_mime_types: string[] }>(
      `select file_size_limit, allowed_mime_types from storage.buckets where id = 'tours'`,
    );
    expect(result.rows[0]?.file_size_limit).toBe(5_242_880);
    expect(result.rows[0]?.allowed_mime_types).toEqual(['image/webp', 'image/jpeg']);
  });
});

describe('invitations', () => {
  it('turns a valid invitation into a membership once', async () => {
    const [invite] = await rows<{ token: string }>(
      owner,
      `insert into public.invitations (tenant_id, email, role, invited_by) values ('tenant-casa-lumen', 'nuevo@example.com', 'editor', $1) returning token`,
      [USERS.lumenOwner],
    );
    const token = invite?.token ?? '';
    const [accepted] = await rows<{ tenant: string }>(
      outsider,
      `select public.accept_invitation($1) as tenant`,
      [token],
    );
    expect(accepted?.tenant).toBe('tenant-casa-lumen');
    expect((await rows(outsider, 'select id from public.tours')).length).toBe(1);
    expect(await fails(outsider, `select public.accept_invitation($1)`, [token])).toMatch(
      /invalid or expired/,
    );
  });
});
