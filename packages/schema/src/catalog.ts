import { z } from 'zod';
import { idSchema, localizedTextSchema } from './common';

export const specValueSchema = z.union([z.string(), z.number(), localizedTextSchema]);
export type SpecValue = z.infer<typeof specValueSchema>;

export const productSpecSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]*$/),
  label: localizedTextSchema,
  value: specValueSchema,
  unit: z.string().max(12).optional(),
});
export type ProductSpec = z.infer<typeof productSpecSchema>;

export const productSchema = z.object({
  id: idSchema,
  tenantId: idSchema,
  sku: z.string().min(1).max(40),
  name: localizedTextSchema,
  category: z.string().min(1).max(40),
  summary: localizedTextSchema,
  specs: z.array(productSpecSchema),
  priceCents: z.number().int().nonnegative().nullable(),
  currency: z.string().length(3),
  approved: z.boolean(),
});
export type Product = z.infer<typeof productSchema>;

export function findSpec(product: Product, key: string): ProductSpec | undefined {
  return product.specs.find((spec) => spec.key === key);
}
