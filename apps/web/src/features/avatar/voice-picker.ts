import type { Locale } from '@umbral/schema';

export type Timbre = 'feminine' | 'masculine';
export type VoiceOption = { name: string; lang: string };

const AURA_TIMBRE: Record<string, Timbre> = {
  celeste: 'feminine',
  carina: 'feminine',
  diana: 'feminine',
  estrella: 'feminine',
  thalia: 'feminine',
  luna: 'feminine',
  athena: 'feminine',
  hera: 'feminine',
  nestor: 'masculine',
  sirio: 'masculine',
  orion: 'masculine',
  apollo: 'masculine',
};

const MASCULINE =
  /\b(jorge|gonzalo|alvaro|álvaro|pablo|raul|raúl|tomas|tomás|gerardo|andres|andrés|emilio|federico|alonso|lorenzo|mateo|saul|saúl|dario|darío|carlos|diego|juan|guy|david|mark|andrew|brian|christopher|eric|roger|steffan|davis|ryan|tony|jason|male)\b/i;
const FEMININE =
  /\b(dalia|salome|salomé|elvira|helena|laura|elena|paloma|camila|catalina|karla|lupe|marina|sabina|ximena|valentina|andrea|zira|aria|jenny|emma|ava|michelle|ana|sonia|libby|samantha|monica|mónica|paulina|female)\b/i;

const NATURAL = /natural|neural/i;
const ONLINE = /online|google|premium|enhanced/i;

const REGION_PREFERENCE: Record<Locale, string[]> = {
  es: ['es-co', 'es-419', 'es-mx', 'es-us', 'es-ar', 'es-cl', 'es-pe', 'es-es'],
  en: ['en-us', 'en-gb', 'en-ca', 'en-au'],
};

export function timbreOf(voiceId: string): Timbre | null {
  const speaker = voiceId.replace(/^aura-2-/, '').replace(/-(es|en)$/, '');
  return AURA_TIMBRE[speaker] ?? null;
}

function timbreOfVoice(name: string): Timbre | null {
  if (FEMININE.test(name)) return 'feminine';
  if (MASCULINE.test(name)) return 'masculine';
  return null;
}

function score(voice: VoiceOption, locale: Locale, timbre: Timbre | null): number {
  const regions = REGION_PREFERENCE[locale];
  const region = regions.indexOf(voice.lang.toLowerCase().replace('_', '-'));
  const voiceTimbre = timbreOfVoice(voice.name);
  let total = 0;
  if (NATURAL.test(voice.name)) total += 100;
  else if (ONLINE.test(voice.name)) total += 50;
  total += region >= 0 ? regions.length - region : 0;
  if (timbre && voiceTimbre === timbre) total += 30;
  if (timbre && voiceTimbre && voiceTimbre !== timbre) total -= 60;
  return total;
}

export function pickVoice<T extends VoiceOption>(
  voices: readonly T[],
  locale: Locale,
  voiceId: string,
): T | null {
  const timbre = timbreOf(voiceId);
  const candidates = voices.filter((voice) => voice.lang.toLowerCase().startsWith(locale));
  let best: T | null = null;
  let bestScore = -Infinity;
  for (const voice of candidates) {
    const value = score(voice, locale, timbre);
    if (value > bestScore) {
      best = voice;
      bestScore = value;
    }
  }
  return best;
}
