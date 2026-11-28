import type { Locale } from '@umbral/schema';

type Words = { one: string; many: string };

const CURRENCIES: { pattern: RegExp; words: Record<Locale, Words> }[] = [
  {
    pattern: /(?:US\$|USD|\$)\s?(\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d[\d.,]*)/g,
    words: {
      es: { one: 'dólar', many: 'dólares' },
      en: { one: 'dollar', many: 'dollars' },
    },
  },
  {
    pattern: /(?:€|EUR)\s?(\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d[\d.,]*)/g,
    words: {
      es: { one: 'euro', many: 'euros' },
      en: { one: 'euro', many: 'euros' },
    },
  },
];

const TIMES: Record<Locale, string> = { es: ' por ', en: ' by ' };

const UNITS: { pattern: RegExp; words: Record<Locale, string> }[] = [
  { pattern: /(\d)\s?cm\b/g, words: { es: '$1 centímetros', en: '$1 centimeters' } },
  { pattern: /(\d)\s?mm\b/g, words: { es: '$1 milímetros', en: '$1 millimeters' } },
  { pattern: /(\d)\s?kg\b/g, words: { es: '$1 kilos', en: '$1 kilograms' } },
];

function spokenAmount(raw: string, locale: Locale): string {
  const thousands = locale === 'es' ? '.' : ',';
  const decimal = locale === 'es' ? ',' : '.';
  const trimmed = raw.replace(/[.,]$/, '').replace(/[ \u00a0\u202f]/g, '');
  const [integer = '', fraction] = trimmed.split(decimal);
  const whole = integer.split(thousands).join('');
  return fraction ? `${whole}${decimal}${fraction}` : whole;
}

export function toSpokenText(text: string, locale: Locale): string {
  let spoken = text;
  for (const { pattern, words } of CURRENCIES) {
    spoken = spoken.replace(pattern, (_match, raw: string) => {
      const amount = spokenAmount(raw, locale);
      const trailing = raw.endsWith('.') || raw.endsWith(',') ? raw.slice(-1) : '';
      const word = amount === '1' ? words[locale].one : words[locale].many;
      return `${amount} ${word}${trailing}`;
    });
  }
  for (const { pattern, words } of UNITS) spoken = spoken.replace(pattern, words[locale]);
  spoken = spoken.replace(/\s*×\s*/g, TIMES[locale]);
  return spoken;
}
