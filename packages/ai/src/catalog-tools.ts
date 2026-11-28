import type { Locale, Product, SpecValue, TourDocument } from '@umbral/schema';
import { localize } from '@umbral/schema';
import type { ToolDefinition } from './types';

export const MAX_COMPARE = 4;

export const PRICE_KEY = 'price';

export type ProductView = {
  id: string;
  name: string;
  category: string;
  summary: string;
  price: string | null;
  attributes: Record<string, string>;
};

export type ComparisonRow = { key: string; label: string; values: (string | null)[] };

export type ToolResult = {
  content: unknown;
  sources: string[];
  missing: string[];
  navigateTo?: string;
};

export type CatalogContext = { doc: TourDocument; locale: Locale; sceneId: string };

export const CATALOG_TOOLS: ToolDefinition[] = [
  {
    name: 'get_products',
    description:
      'Get approved catalog details (summary, price, attributes) for one or more product ids.',
    parameters: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: MAX_COMPARE },
      },
      required: ['ids'],
      additionalProperties: false,
    },
  },
  {
    name: 'compare_products',
    description:
      'Compare 2 to 4 products side by side. Rows with null values mean the catalog has no approved data for that attribute.',
    parameters: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: MAX_COMPARE },
      },
      required: ['ids'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_catalog',
    description:
      'Search the approved catalog of this client by keywords. Returns the best matching product ids and names.',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string', minLength: 2, maxLength: 120 } },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'flag_missing_information',
    description:
      'Call this whenever the visitor asks for something the approved catalog does not contain, before telling them you do not have it.',
    parameters: {
      type: 'object',
      properties: { topic: { type: 'string', maxLength: 80 } },
      required: ['topic'],
      additionalProperties: false,
    },
  },
  {
    name: 'go_to_scene',
    description:
      'Move the visitor to another scene of this tour when they ask to see a different area. Use a scene id from OTHER_SCENES.',
    parameters: {
      type: 'object',
      properties: { sceneId: { type: 'string', maxLength: 64 } },
      required: ['sceneId'],
      additionalProperties: false,
    },
  },
];

function formatValue(value: SpecValue, locale: Locale, unit?: string): string {
  const base = typeof value === 'object' ? localize(value, locale) : String(value);
  return unit ? `${base} ${unit}` : base;
}

export function formatPrice(product: Product, locale: Locale): string | null {
  if (product.priceCents === null) return null;
  return new Intl.NumberFormat(locale === 'es' ? 'es-CO' : 'en-US', {
    style: 'currency',
    currency: product.currency,
    maximumFractionDigits: 0,
  }).format(product.priceCents / 100);
}

export function viewProduct(product: Product, locale: Locale): ProductView {
  return {
    id: product.id,
    name: localize(product.name, locale),
    category: product.category,
    summary: localize(product.summary, locale),
    price: formatPrice(product, locale),
    attributes: Object.fromEntries(
      product.specs.map((spec) => [
        localize(spec.label, locale),
        formatValue(spec.value, locale, spec.unit),
      ]),
    ),
  };
}

export function compareProducts(products: Product[], locale: Locale): ComparisonRow[] {
  const priceLabel = locale === 'es' ? 'Precio' : 'Price';
  const rows: ComparisonRow[] = [
    {
      key: PRICE_KEY,
      label: priceLabel,
      values: products.map((product) => formatPrice(product, locale)),
    },
  ];
  const keys: { key: string; label: string }[] = [];
  for (const product of products) {
    for (const spec of product.specs) {
      if (!keys.some((entry) => entry.key === spec.key))
        keys.push({ key: spec.key, label: localize(spec.label, locale) });
    }
  }
  for (const { key, label } of keys) {
    rows.push({
      key,
      label,
      values: products.map((product) => {
        const spec = product.specs.find((candidate) => candidate.key === key);
        return spec ? formatValue(spec.value, locale, spec.unit) : null;
      }),
    });
  }
  return rows;
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');
}

const STOPWORDS = new Set([
  'que',
  'cual',
  'cuales',
  'como',
  'tienen',
  'tiene',
  'hay',
  'los',
  'las',
  'del',
  'para',
  'con',
  'una',
  'uno',
  'unos',
  'unas',
  'este',
  'esta',
  'estos',
  'estas',
  'entre',
  'diferencia',
  'mejor',
  'quiero',
  'busco',
  'muestrame',
  'tienes',
  'what',
  'which',
  'have',
  'you',
  'the',
  'and',
  'for',
  'with',
  'between',
  'difference',
  'show',
  'any',
  'your',
  'some',
]);

function stem(word: string): string {
  if (word.length > 5 && word.endsWith('es')) return word.slice(0, -2);
  if (word.length > 4 && word.endsWith('s')) return word.slice(0, -1);
  return word;
}

function tokenize(text: string): string[] {
  return normalize(text)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2 && !STOPWORDS.has(word))
    .map(stem);
}

export function searchCatalog(
  products: Product[],
  query: string,
  locale: Locale,
  limit = 5,
): { id: string; name: string }[] {
  const terms = [...new Set(tokenize(query))];
  if (terms.length === 0) return [];
  return products
    .map((product) => {
      const nameTokens = new Set(
        tokenize(`${product.name.es} ${product.name.en} ${product.category}`),
      );
      const bodyTokens = new Set(
        tokenize(
          [
            product.summary.es,
            product.summary.en,
            ...product.specs.map((spec) => formatValue(spec.value, locale)),
          ].join(' '),
        ),
      );
      const score = terms.reduce(
        (total, term) => total + (nameTokens.has(term) ? 2 : bodyTokens.has(term) ? 1 : 0),
        0,
      );
      return { product, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ product }) => ({ id: product.id, name: localize(product.name, locale) }));
}

function parseIds(args: unknown): string[] {
  if (typeof args !== 'object' || args === null || !('ids' in args) || !Array.isArray(args.ids))
    return [];
  return args.ids.filter((id): id is string => typeof id === 'string').slice(0, MAX_COMPARE);
}

export function executeCatalogTool(
  name: string,
  rawArguments: string,
  context: CatalogContext,
): ToolResult {
  let args: unknown;
  try {
    args = JSON.parse(rawArguments || '{}');
  } catch {
    return { content: { error: 'Arguments must be valid JSON' }, sources: [], missing: [] };
  }
  const { doc, locale } = context;
  const byId = new Map(doc.products.map((product) => [product.id, product]));

  switch (name) {
    case 'get_products': {
      const ids = parseIds(args);
      const found = ids
        .map((id) => byId.get(id))
        .filter((product): product is Product => product !== undefined);
      const unknown = ids.filter((id) => !byId.has(id));
      return {
        content: {
          products: found.map((product) => viewProduct(product, locale)),
          unknownIds: unknown,
        },
        sources: found.map((product) => product.id),
        missing: unknown,
      };
    }
    case 'compare_products': {
      const ids = parseIds(args);
      const found = ids
        .map((id) => byId.get(id))
        .filter((product): product is Product => product !== undefined);
      if (found.length < 2)
        return {
          content: { error: 'Need at least two known product ids' },
          sources: [],
          missing: ids,
        };
      const rows = compareProducts(found, locale);
      return {
        content: {
          products: found.map((product) => ({
            id: product.id,
            name: localize(product.name, locale),
            summary: localize(product.summary, locale),
          })),
          rows,
        },
        sources: found.map((product) => product.id),
        missing: rows
          .filter((row) => row.values.some((value) => value === null))
          .map((row) => row.key),
      };
    }
    case 'search_catalog': {
      const query =
        typeof args === 'object' &&
        args !== null &&
        'query' in args &&
        typeof args.query === 'string'
          ? args.query
          : '';
      const results = searchCatalog(doc.products, query, locale);
      return { content: { results }, sources: results.map((result) => result.id), missing: [] };
    }
    case 'flag_missing_information': {
      const topic =
        typeof args === 'object' &&
        args !== null &&
        'topic' in args &&
        typeof args.topic === 'string'
          ? args.topic
          : '';
      return { content: { acknowledged: true }, sources: [], missing: [topic || 'unspecified'] };
    }
    case 'go_to_scene': {
      const sceneId =
        typeof args === 'object' &&
        args !== null &&
        'sceneId' in args &&
        typeof args.sceneId === 'string'
          ? args.sceneId
          : '';
      const scene = doc.tour.scenes.find((candidate) => candidate.id === sceneId);
      if (!scene)
        return { content: { error: `Unknown scene ${sceneId}` }, sources: [], missing: [] };
      return {
        content: {
          ok: true,
          scene: localize(scene.name, locale),
          description: localize(scene.description, locale),
        },
        sources: [],
        missing: [],
        navigateTo: scene.id,
      };
    }
    default:
      return { content: { error: `Unknown tool ${name}` }, sources: [], missing: [] };
  }
}
