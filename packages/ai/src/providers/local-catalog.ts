import type { ComparisonRow, ProductView } from '../catalog-tools';
import { MAX_COMPARE } from '../catalog-tools';
import type { LlmChunk, LlmMessage, LlmProvider, LlmRequest, ToolCall } from '../types';

type Locale = 'es' | 'en';
type Intent =
  'price' | 'delivery' | 'warranty' | 'material' | 'size' | 'year' | 'author' | 'unknown-topic';

const INTENT_KEYWORDS: Record<Intent, string[]> = {
  price: ['precio', 'cuesta', 'cuanto vale', 'valor', 'price', 'cost', 'how much'],
  delivery: ['entrega', 'demora', 'envio', 'delivery', 'ship', 'arrive', 'llega'],
  warranty: ['garantia', 'warranty', 'guarantee'],
  material: [
    'material',
    'tapiz',
    'tela',
    'hecho de',
    'made of',
    'fabric',
    'upholstery',
    'tecnica',
    'technique',
  ],
  size: ['medida', 'ancho', 'tamano', 'dimension', 'mide', 'size', 'width', 'grande', 'big'],
  year: ['ano', 'cuando', 'fecha', 'year', 'when', 'date'],
  author: ['autor', 'autora', 'artista', 'quien', 'author', 'artist', 'who made'],
  'unknown-topic': [
    'disponib',
    'stock',
    'inventario',
    'color',
    'financ',
    'cuotas',
    'procedencia',
    'provenance',
    'adquisicion',
    'acquired',
    'installment',
  ],
};

const INTENT_KEYS: Record<Exclude<Intent, 'unknown-topic'>, string[]> = {
  price: ['price'],
  delivery: ['delivery'],
  warranty: ['warranty'],
  material: ['material', 'technique'],
  size: ['width', 'depth', 'height', 'diameter'],
  year: ['year'],
  author: ['author'],
};

const COMPARE_KEYWORDS = [
  'diferencia',
  'diferencian',
  'compar',
  'versus',
  ' vs',
  'mejor',
  'difference',
  'differ',
  'better',
];
const DEFAULT_KEYS = [
  'seats',
  'width',
  'material',
  'technique',
  'author',
  'year',
  'delivery',
  'diameter',
  'height',
];

function normalize(text: string): string {
  return ` ${text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')} `;
}

function detectIntent(question: string): Intent | null {
  const text = normalize(question);
  for (const intent of Object.keys(INTENT_KEYWORDS) as Intent[]) {
    if (INTENT_KEYWORDS[intent].some((keyword) => text.includes(keyword))) return intent;
  }
  return null;
}

function joinList(items: string[], locale: Locale): string {
  if (items.length <= 1) return items.join('');
  const last = items.at(-1) ?? '';
  return `${items.slice(0, -1).join(', ')} ${locale === 'es' ? 'y' : 'and'} ${last}`;
}

type LabeledId = { id: string; name: string };

function parseLabeledIds(line: string): LabeledId[] {
  return [...line.matchAll(/([a-z0-9-]+) \(([^)]+)\)/g)].map((match) => ({
    id: match[1] ?? '',
    name: match[2] ?? '',
  }));
}

function readContext(messages: LlmMessage[]): {
  locale: Locale;
  selected: string[];
  question: string;
  toolResults: { name: string; content: string }[];
  scenes: LabeledId[];
  currentScene: { name: string; description: string } | null;
  sceneProducts: LabeledId[];
  guide: string | null;
} {
  const system = messages.find((message) => message.role === 'system')?.content ?? '';
  const guide = /^You are ([^,]+),/.exec(system)?.[1] ?? null;
  const scenes = parseLabeledIds(/OTHER_SCENES: (.*)/.exec(system)?.[1] ?? '');
  const sceneProducts = parseLabeledIds(
    /Products visible in this scene: (.*)/.exec(system)?.[1] ?? '',
  );
  const sceneMatch = /Current scene: [a-z0-9-]+ — ([^:\n]+): (.*)/.exec(system);
  const currentScene = sceneMatch
    ? { name: sceneMatch[1] ?? '', description: sceneMatch[2] ?? '' }
    : null;
  const locale: Locale = system.includes('answer in English') ? 'en' : 'es';
  const selectedLine = /SELECTED_PRODUCTS: (.*)/.exec(system)?.[1] ?? '';
  const selected = [...selectedLine.matchAll(/([a-z0-9-]+) \(/g)]
    .map((match) => match[1] ?? '')
    .filter(Boolean);
  let lastUser = -1;
  messages.forEach((message, index) => {
    if (message.role === 'user') lastUser = index;
  });
  const question = lastUser >= 0 ? (messages[lastUser] as { content: string }).content : '';
  const toolResults = messages
    .slice(lastUser + 1)
    .filter((message): message is Extract<LlmMessage, { role: 'tool' }> => message.role === 'tool')
    .map((message) => ({ name: message.name, content: message.content }));
  return { locale, selected, question, toolResults, scenes, currentScene, sceneProducts, guide };
}

type Context = ReturnType<typeof readContext>;

const GREETINGS = new Set(['hola', 'buenas', 'buenos', 'buen', 'saludos', 'hello', 'hi', 'hey']);
const MAX_GREETING_WORDS = 4;

const OVERVIEW_KEYWORDS = [
  'resum',
  'que hay',
  'que tienes aqui',
  'que veo',
  'describ',
  'esta sala',
  'este lugar',
  'este espacio',
  'este inmueble',
  'este sitio',
  'summar',
  'overview',
  'what is here',
  "what's here",
  'whats here',
  'what is in this',
  "what's in this",
  'this room',
  'this place',
  'this space',
  'this gallery',
];

function isGreeting(question: string): boolean {
  const words = normalize(question)
    .split(/[^a-z]+/)
    .filter(Boolean);
  return words.length > 0 && words.length <= MAX_GREETING_WORDS && GREETINGS.has(words[0] ?? '');
}

function namesAProduct(question: string, products: LabeledId[]): boolean {
  const text = normalize(question);
  return products.some((product) =>
    normalize(product.name)
      .split(/[^a-z0-9]+/)
      .some((word) => word.length > 3 && text.includes(word)),
  );
}

function wantsComparison(question: string): boolean {
  const text = normalize(question);
  return COMPARE_KEYWORDS.some((keyword) => text.includes(keyword));
}

function wantsOverview(context: Context): boolean {
  if (context.selected.length > 0 || context.sceneProducts.length === 0) return false;
  const text = normalize(context.question);
  if (!OVERVIEW_KEYWORDS.some((keyword) => text.includes(keyword))) return false;
  if (wantsComparison(context.question)) return false;
  return !namesAProduct(context.question, context.sceneProducts);
}

function nameMatches(question: string, name: string): number {
  const text = normalize(question);
  return normalize(name)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 3 && text.includes(word)).length;
}

function clearBestMatch(question: string, results: LabeledId[]): LabeledId | null {
  const scored = results
    .map((result) => ({ result, score: nameMatches(question, result.name) }))
    .sort((a, b) => b.score - a.score);
  const [best, runnerUp] = scored;
  if (!best || best.score === 0) return null;
  if (runnerUp && runnerUp.score >= best.score) return null;
  return best.result;
}

function asClause(text: string): string {
  const trimmed = text.trim().replace(/[.!]+$/, '');
  return trimmed.charAt(0).toLowerCase() + trimmed.slice(1);
}

function greet(context: Context): string {
  const { locale, currentScene, sceneProducts, guide } = context;
  const names = joinList(
    sceneProducts.slice(0, 3).map((product) => product.name),
    locale,
  );
  if (locale === 'es') {
    const who = guide ? `¡Hola! Soy ${guide}.` : '¡Hola!';
    const where = currentScene ? ` Estás en «${currentScene.name}».` : '';
    const offer = names
      ? `Puedo contarte sobre ${names}, o llevarte a otra sala.`
      : 'Puedo contarte sobre este recorrido o llevarte a otra sala.';
    return `${who}${where} ${offer} ¿Por dónde empezamos?`;
  }
  const who = guide ? `Hi, I'm ${guide}!` : 'Hi!';
  const where = currentScene ? ` You're in the ${currentScene.name}.` : '';
  const offer = names
    ? `I can tell you about ${names}, or take you to another room.`
    : 'I can tell you about this tour or take you to another room.';
  return `${who}${where} ${offer} Where shall we start?`;
}

function describeScene(context: Context, products: ProductView[]): string {
  const { locale, currentScene } = context;
  const joiner = locale === 'es' ? 'a' : 'at';
  const items = joinList(
    products.map((product) =>
      product.price ? `${product.name} ${joiner} ${product.price}` : product.name,
    ),
    locale,
  );
  if (locale === 'es') {
    const intro = currentScene
      ? `Te cuento rápido: en ${currentScene.name} hay ${asClause(currentScene.description)}. `
      : '';
    return `${intro}Te destaco ${items}. Si algo te llama la atención, tócalo y te doy los detalles.`;
  }
  const intro = currentScene
    ? `Quick overview: the ${currentScene.name} has ${asClause(currentScene.description)}. `
    : '';
  return `${intro}Highlights: ${items}. If anything catches your eye, tap it and I'll give you the details.`;
}

const NAVIGATION_KEYWORDS = [
  'muestra',
  'llevame',
  'lleva',
  'quiero ver',
  'ir a ',
  'vamos',
  'show me',
  'take me',
  'go to',
  'see the',
];

function sceneRequested(
  question: string,
  scenes: { id: string; name: string }[],
): { id: string; name: string } | null {
  const text = normalize(question);
  if (!NAVIGATION_KEYWORDS.some((keyword) => text.includes(keyword))) return null;
  return (
    scenes.find((scene) =>
      normalize(scene.name)
        .split(/[^a-z0-9]+/)
        .some((word) => word.length > 3 && text.includes(word)),
    ) ?? null
  );
}

function call(name: string, args: unknown): ToolCall {
  return {
    id: `local_${name}_${Math.random().toString(36).slice(2, 8)}`,
    name,
    arguments: JSON.stringify(args),
  };
}

function missingNote(label: string, subject: string, locale: Locale): string {
  return locale === 'es'
    ? `No tengo ${label.toLowerCase()} de ${subject} en la información aprobada. ¿Te cuento lo que sí tengo de esa pieza?`
    : `I don't have the ${label.toLowerCase()} for ${subject} in the approved information. Shall I tell you what I do know about it?`;
}

function describeComparison(
  products: { name: string }[],
  rows: ComparisonRow[],
  intent: Intent | null,
  locale: Locale,
): { text: string; missingTopic: string | null } {
  const targetKeys = intent && intent !== 'unknown-topic' ? INTENT_KEYS[intent] : null;
  const chosen = targetKeys
    ? rows.filter((row) => targetKeys.includes(row.key))
    : [
        ...rows.filter((row) => row.key === 'price' && row.values.every((value) => value !== null)),
        ...DEFAULT_KEYS.map((key) =>
          rows.find((row) => row.key === key && row.values.every((value) => value !== null)),
        ).filter((row): row is ComparisonRow => row !== undefined),
      ].slice(0, 4);

  const sentences = products.map((product, index) => {
    const parts = chosen
      .map((row) => (row.values[index] ? `${row.label.toLowerCase()} ${row.values[index]}` : null))
      .filter((part): part is string => part !== null);
    return parts.length > 0 ? `${product.name}: ${parts.join(', ')}.` : '';
  });

  let missingTopic: string | null = null;
  let note = '';
  for (const row of targetKeys ? chosen : []) {
    const missingIndex = row.values.findIndex((value) => value === null);
    if (missingIndex >= 0) {
      missingTopic = row.key;
      note = missingNote(row.label, products[missingIndex]?.name ?? '', locale);
      break;
    }
  }
  if (targetKeys && chosen.length === 0) {
    missingTopic = targetKeys[0] ?? 'unknown';
    note = missingNote(
      locale === 'es' ? 'ese dato' : 'that detail',
      joinList(
        products.map((product) => product.name),
        locale,
      ),
      locale,
    );
  }
  return { text: [...sentences.filter(Boolean), note].join(' ').trim(), missingTopic };
}

function describeProduct(
  product: ProductView,
  intent: Intent | null,
  locale: Locale,
): { text: string; missingTopic: string | null } {
  if (intent === 'price') {
    if (product.price) return { text: `${product.name}: ${product.price}.`, missingTopic: null };
    return {
      text: missingNote(locale === 'es' ? 'el precio' : 'the price', product.name, locale),
      missingTopic: 'price',
    };
  }
  const entries = Object.entries(product.attributes);
  if (intent && intent !== 'unknown-topic') {
    const labelsByIntent: Record<string, string[]> = {
      delivery: ['entrega', 'delivery'],
      warranty: ['garantía', 'warranty'],
      material: ['tapiz', 'material', 'técnica', 'technique', 'upholstery'],
      size: ['ancho', 'fondo', 'alto', 'diámetro', 'width', 'depth', 'height', 'diameter'],
      year: ['año', 'year'],
      author: ['autoría', 'author'],
    };
    const wanted = labelsByIntent[intent] ?? [];
    const found = entries.filter(([label]) => wanted.includes(label.toLowerCase()));
    if (found.length === 0)
      return { text: missingNote(wanted[0] ?? '', product.name, locale), missingTopic: intent };
    return {
      text: `${product.name}: ${found.map(([label, value]) => `${label.toLowerCase()} ${value}`).join(', ')}.`,
      missingTopic: null,
    };
  }
  const highlights = entries.slice(0, 2).map(([label, value]) => `${label.toLowerCase()} ${value}`);
  const details = highlights.join(', ');
  const detailSentence = details ? ` ${details.charAt(0).toUpperCase()}${details.slice(1)}.` : '';
  const price = product.price
    ? locale === 'es'
      ? ` Su precio es ${product.price}.`
      : ` It costs ${product.price}.`
    : '';
  return {
    text: `${product.name}: ${product.summary}${detailSentence}${price}`,
    missingTopic: null,
  };
}

function answerFromTools(context: Context): {
  text: string;
  missingTopic: string | null;
} {
  const { locale, question, toolResults } = context;
  const intent = detectIntent(question);
  const latest = toolResults.filter((result) => result.name !== 'flag_missing_information').at(-1);
  if (!latest) return { text: '', missingTopic: null };
  const content = JSON.parse(latest.content) as Record<string, unknown>;

  if (intent === 'unknown-topic') {
    const names = Array.isArray(content.products)
      ? (content.products as { name: string }[]).map((product) => product.name)
      : [];
    return {
      text: missingNote(
        locale === 'es' ? 'ese dato' : 'that detail',
        joinList(names, locale) || (locale === 'es' ? 'este producto' : 'this product'),
        locale,
      ),
      missingTopic: 'unknown-topic',
    };
  }
  if (latest.name === 'compare_products' && Array.isArray(content.rows)) {
    return describeComparison(
      content.products as { name: string }[],
      content.rows as ComparisonRow[],
      intent,
      locale,
    );
  }
  if (latest.name === 'get_products' && Array.isArray(content.products)) {
    const products = content.products as ProductView[];
    if (intent === null && wantsOverview(context)) {
      return { text: describeScene(context, products), missingTopic: null };
    }
    const described = products.map((product) => describeProduct(product, intent, locale));
    return {
      text: described.map((entry) => entry.text).join(' '),
      missingTopic: described.find((entry) => entry.missingTopic)?.missingTopic ?? null,
    };
  }
  if (latest.name === 'search_catalog' && Array.isArray(content.results)) {
    const names = (content.results as { name: string }[]).map((result) => result.name);
    if (names.length === 0) {
      return {
        text:
          locale === 'es'
            ? 'No encontré nada parecido en el catálogo aprobado. ¿Te muestro lo que hay en esta sala?'
            : "I couldn't find anything like that in the approved catalog. Shall I show you what is in this room?",
        missingTopic: 'search',
      };
    }
    return {
      text:
        locale === 'es'
          ? `Tengo ${joinList(names, locale)}. ¿Cuál te interesa? Tócalo en el recorrido y te cuento los detalles.`
          : `I have ${joinList(names, locale)}. Which one interests you? Tap it in the tour and I'll share the details.`,
      missingTopic: null,
    };
  }
  return { text: '', missingTopic: null };
}

async function* streamText(text: string): AsyncIterable<LlmChunk> {
  const words = text.split(/(\s+)/);
  for (let index = 0; index < words.length; index += 6) {
    yield { type: 'text', text: words.slice(index, index + 6).join('') };
    await Promise.resolve();
  }
}

function tokens(messages: LlmMessage[]): number {
  return Math.ceil(messages.reduce((total, message) => total + message.content.length, 0) / 4);
}

export function createLocalCatalogProvider(): LlmProvider {
  async function* stream(request: LlmRequest): AsyncIterable<LlmChunk> {
    const context = readContext(request.messages);
    const inputTokens = tokens(request.messages);
    const flagged = context.toolResults.some(
      (result) => result.name === 'flag_missing_information',
    );
    const comparing = wantsComparison(context.question);

    const destination = sceneRequested(context.question, context.scenes);
    if (context.toolResults.length === 0 && request.tools?.length && destination) {
      yield { type: 'tool_calls', calls: [call('go_to_scene', { sceneId: destination.id })] };
      yield { type: 'usage', inputTokens, outputTokens: 12 };
      return;
    }
    const lastTool = context.toolResults.at(-1);
    if (lastTool?.name === 'go_to_scene') {
      const result = JSON.parse(lastTool.content) as { scene?: string; description?: string };
      const text =
        context.locale === 'es'
          ? `Vamos a ${result.scene ?? 'la siguiente sala'}. ${result.description ?? ''}`.trim()
          : `Let's go to ${result.scene ?? 'the next room'}. ${result.description ?? ''}`.trim();
      yield* streamText(text);
      yield { type: 'usage', inputTokens, outputTokens: Math.ceil(text.length / 4) };
      return;
    }

    if (context.toolResults.length === 0 && isGreeting(context.question)) {
      const text = greet(context);
      yield* streamText(text);
      yield { type: 'usage', inputTokens, outputTokens: Math.ceil(text.length / 4) };
      return;
    }

    if (context.toolResults.length === 0 && request.tools?.length) {
      if (wantsOverview(context)) {
        const ids = context.sceneProducts.slice(0, MAX_COMPARE).map((product) => product.id);
        yield { type: 'tool_calls', calls: [call('get_products', { ids })] };
      } else if (context.selected.length >= 2) {
        yield {
          type: 'tool_calls',
          calls: [call('compare_products', { ids: context.selected.slice(0, 4) })],
        };
      } else if (context.selected.length === 1) {
        yield { type: 'tool_calls', calls: [call('get_products', { ids: context.selected })] };
      } else {
        yield { type: 'tool_calls', calls: [call('search_catalog', { query: context.question })] };
      }
      yield { type: 'usage', inputTokens, outputTokens: 24 };
      return;
    }

    const lastResult = context.toolResults.at(-1);
    if (lastResult?.name === 'search_catalog' && request.tools?.length) {
      const found = (JSON.parse(lastResult.content) as { results?: LabeledId[] }).results ?? [];
      const single = found.length === 1 ? found[0] : clearBestMatch(context.question, found);
      const followUp =
        comparing && found.length >= 2
          ? call('compare_products', { ids: found.slice(0, 2).map((result) => result.id) })
          : single
            ? call('get_products', { ids: [single.id] })
            : null;
      if (followUp) {
        yield { type: 'tool_calls', calls: [followUp] };
        yield { type: 'usage', inputTokens, outputTokens: 20 };
        return;
      }
    }

    const answer = answerFromTools(context);
    if (answer.missingTopic && !flagged && request.tools?.length) {
      yield {
        type: 'tool_calls',
        calls: [call('flag_missing_information', { topic: answer.missingTopic })],
      };
      yield { type: 'usage', inputTokens, outputTokens: 16 };
      return;
    }

    const fallback =
      context.locale === 'es'
        ? 'Puedo contarte sobre los productos de este recorrido. Toca uno o pregúntame por su nombre.'
        : 'I can tell you about the products in this tour. Tap one or ask me by name.';
    const text = answer.text || fallback;
    yield* streamText(text);
    yield { type: 'usage', inputTokens, outputTokens: Math.ceil(text.length / 4) };
  }

  return {
    name: 'local',
    model: 'umbral-catalog-rules-v1',
    pricing: { inputPerMillion: 0, outputPerMillion: 0 },
    stream,
  };
}
