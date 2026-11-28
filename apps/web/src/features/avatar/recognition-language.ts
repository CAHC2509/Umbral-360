import type { Locale } from '@umbral/schema';

const FALLBACK_LANGUAGE: Record<Locale, string> = { es: 'es-MX', en: 'en-US' };
const COUNTRY_TAG = /^([a-z]{2})-([a-z]{2})$/i;

export function recognitionLanguage(locale: Locale, browserLanguages: readonly string[]): string {
  for (const tag of browserLanguages) {
    const match = COUNTRY_TAG.exec(tag);
    if (match?.[1]?.toLowerCase() === locale && match[2])
      return `${locale}-${match[2].toUpperCase()}`;
  }
  return FALLBACK_LANGUAGE[locale];
}
