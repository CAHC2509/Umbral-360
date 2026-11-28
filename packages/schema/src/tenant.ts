import { z } from 'zod';
import { hexColorSchema, idSchema, localeSchema, localizedTextSchema, slugSchema } from './common';

export const ROLES = ['owner', 'editor', 'viewer'] as const;
export const roleSchema = z.enum(ROLES);
export type Role = z.infer<typeof roleSchema>;

export const brandSchema = z.object({
  accent: hexColorSchema,
  wordmark: z.string().min(1).max(32),
  tagline: localizedTextSchema,
});
export type Brand = z.infer<typeof brandSchema>;

export const tenantSchema = z.object({
  id: idSchema,
  slug: slugSchema,
  name: z.string().min(1).max(80),
  brand: brandSchema,
  defaultLocale: localeSchema,
});
export type Tenant = z.infer<typeof tenantSchema>;

const ROLE_RANK: Record<Role, number> = { viewer: 0, editor: 1, owner: 2 };

export function roleAtLeast(role: Role, required: Role): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[required];
}
