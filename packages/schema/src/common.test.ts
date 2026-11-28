import { describe, expect, it } from 'vitest';
import { chatRequestSchema } from './chat';
import { localize, slugSchema } from './common';
import { roleAtLeast } from './tenant';

describe('localize', () => {
  it('returns the requested locale', () => {
    expect(localize({ es: 'Sofá', en: 'Sofa' }, 'en')).toBe('Sofa');
  });

  it('falls back to the other locale when the text is empty', () => {
    expect(localize({ es: 'Sofá', en: ' ' }, 'en')).toBe('Sofá');
  });
});

describe('slugSchema', () => {
  it.each(['casa-lumen', 'museo2'])('accepts %s', (slug) => {
    expect(slugSchema.safeParse(slug).success).toBe(true);
  });

  it.each(['Casa', 'casa--lumen', '-casa', 'a'])('rejects %s', (slug) => {
    expect(slugSchema.safeParse(slug).success).toBe(false);
  });
});

describe('roleAtLeast', () => {
  it('orders roles from viewer to owner', () => {
    expect(roleAtLeast('owner', 'editor')).toBe(true);
    expect(roleAtLeast('editor', 'editor')).toBe(true);
    expect(roleAtLeast('viewer', 'editor')).toBe(false);
  });
});

describe('chatRequestSchema', () => {
  const base = {
    tenantSlug: 'casa-lumen',
    tourSlug: 'showroom',
    version: 1,
    sceneId: 'sala',
    avatarId: 'valeria',
    locale: 'es',
    selectedProductIds: ['p1', 'p2'],
  };

  it('requires the last message to come from the visitor', () => {
    const result = chatRequestSchema.safeParse({
      ...base,
      messages: [{ role: 'assistant', content: 'Hola' }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects questions longer than the limit', () => {
    const result = chatRequestSchema.safeParse({
      ...base,
      messages: [{ role: 'user', content: 'x'.repeat(601) }],
    });
    expect(result.success).toBe(false);
  });

  it('accepts a comparison question', () => {
    const result = chatRequestSchema.safeParse({
      ...base,
      messages: [{ role: 'user', content: '¿Cuál es la diferencia entre estos dos?' }],
    });
    expect(result.success).toBe(true);
  });
});
