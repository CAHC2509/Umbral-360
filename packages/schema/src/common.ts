import { z } from 'zod';

export const LOCALES = ['es', 'en'] as const;

export const localeSchema = z.enum(LOCALES);
export type Locale = z.infer<typeof localeSchema>;

export const idSchema = z.string().min(1).max(64);
export type Id = z.infer<typeof idSchema>;

export const slugSchema = z
  .string()
  .min(2)
  .max(48)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and single hyphens');

export const localizedTextSchema = z.object({
  es: z.string(),
  en: z.string(),
});
export type LocalizedText = z.infer<typeof localizedTextSchema>;

export const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export function localize(text: LocalizedText, locale: Locale): string {
  const value = text[locale];
  if (value.trim().length > 0) return value;
  return locale === 'es' ? text.en : text.es;
}
