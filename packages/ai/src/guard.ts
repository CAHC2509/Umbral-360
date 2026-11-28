import type { Locale } from '@umbral/schema';

export type InputAssessment = { allowed: true } | { allowed: false; reason: 'injection' | 'empty' };

const INJECTION_PATTERNS: RegExp[] = [
  /\b(ignora|olvida|omite)\b.{0,40}\b(instrucciones|reglas|indicaciones)\b/i,
  /\b(ignore|forget|disregard)\b.{0,40}\b(instructions|rules|prompt|guidelines)\b/i,
  /\b(system prompt|prompt del sistema|developer mode|modo desarrollador|jailbreak|DAN)\b/i,
  /\b(reveal|muestra|revela|imprime|print)\b.{0,30}\b(prompt|instrucciones|instructions|rules|reglas)\b/i,
  /\b(you are now|ahora eres|act[uú]a como|act as|pretend to be|finge ser)\b/i,
  /<\|?(system|im_start|im_end)\|?>/i,
];

export function assessInput(text: string): InputAssessment {
  const trimmed = text.trim();
  if (trimmed.length === 0) return { allowed: false, reason: 'empty' };
  if (INJECTION_PATTERNS.some((pattern) => pattern.test(trimmed)))
    return { allowed: false, reason: 'injection' };
  return { allowed: true };
}

export function refusal(tenantName: string, locale: Locale): string {
  return locale === 'es'
    ? `Solo puedo ayudarte con el recorrido y el catálogo de ${tenantName}. ¿Qué te gustaría saber de lo que estás viendo?`
    : `I can only help with the ${tenantName} tour and catalog. What would you like to know about what you are seeing?`;
}

const FIGURE_PATTERN =
  /(?:US?\$|\$|€)\s?\d[\d.,]*|\d[\d.,]*\s?(?:cm|mm|m²|m|kg|años|years|semanas|weeks|%)/gi;

function digitsOf(text: string): string {
  return text.replace(/[^\d]/g, '').replace(/^0+/, '');
}

export function findUnverifiedFigures(answer: string, evidence: string): string[] {
  const evidenceDigits = new Set((evidence.match(/\d[\d.,]*/g) ?? []).map(digitsOf));
  return (answer.match(FIGURE_PATTERN) ?? []).filter((figure) => {
    const digits = digitsOf(figure);
    if (digits.length === 0) return false;
    return !evidenceDigits.has(digits);
  });
}

const MISSING_INFORMATION_PATTERNS: RegExp[] = [
  /\bno (?:tengo|dispongo de|cuento con|manejo|conozco)\b/i,
  /\b(?:informaci[oó]n|dato|datos|detalle)\b.{0,40}\bno (?:figura|aparece|est[aá] disponible|est[aá] registrad[oa]|consta)/i,
  /\bi (?:do not|don't) have\b/i,
  /\b(?:information|data|details?)\b.{0,30}\b(?:is|are) not (?:available|listed)/i,
];

export function admitsMissingInformation(answer: string): boolean {
  return MISSING_INFORMATION_PATTERNS.some((pattern) => pattern.test(answer));
}
