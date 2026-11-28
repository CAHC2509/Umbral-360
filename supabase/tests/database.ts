import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite-pgvector';
import { demoTenants } from '@umbral/demo-content';
import { buildSeedSql } from '../scripts/seed-sql';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const USERS = {
  lumenOwner: '00000000-0000-4000-8000-000000000001',
  lumenViewer: '00000000-0000-4000-8000-000000000002',
  museoEditor: '00000000-0000-4000-8000-000000000003',
  outsider: '00000000-0000-4000-8000-000000000004',
} as const;

export type Actor = { role: 'anon' } | { role: 'authenticated'; userId: string };

export async function createDatabase(): Promise<PGlite> {
  const db = await PGlite.create({ extensions: { vector } });
  await db.exec(readFileSync(path.join(root, 'tests/auth-stub.sql'), 'utf8'));
  const migrations = readdirSync(path.join(root, 'migrations'))
    .filter((file) => file.endsWith('.sql'))
    .sort();
  for (const file of migrations)
    await db.exec(readFileSync(path.join(root, 'migrations', file), 'utf8'));
  await db.exec(buildSeedSql(demoTenants));
  await db.exec(`
    insert into public.memberships (tenant_id, user_id, role) values
      ('tenant-casa-lumen', '${USERS.lumenOwner}', 'owner'),
      ('tenant-casa-lumen', '${USERS.lumenViewer}', 'viewer'),
      ('tenant-museo-arcilla', '${USERS.museoEditor}', 'editor');
  `);
  return db;
}

export async function as<T>(db: PGlite, actor: Actor, work: () => Promise<T>): Promise<T> {
  await db.exec(`set role ${actor.role}`);
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [
    actor.role === 'authenticated' ? actor.userId : '',
  ]);
  try {
    return await work();
  } finally {
    await db.exec('reset role');
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
  }
}
