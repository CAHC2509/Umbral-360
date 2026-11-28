import { describe, expect, it } from 'vitest';
import { recognitionLanguage } from './recognition-language';

describe('recognitionLanguage', () => {
  it('uses the regional variant the visitor already prefers', () => {
    expect(recognitionLanguage('es', ['es-CO', 'en-US'])).toBe('es-CO');
    expect(recognitionLanguage('en', ['es-CO', 'en-GB'])).toBe('en-GB');
  });

  it('never asks for a generic region the recognizers reject', () => {
    expect(recognitionLanguage('es', ['es-419'])).toBe('es-MX');
    expect(recognitionLanguage('es', ['es'])).toBe('es-MX');
    expect(recognitionLanguage('en', [])).toBe('en-US');
  });

  it('accepts lowercase regions from the browser', () => {
    expect(recognitionLanguage('es', ['es-ar'])).toBe('es-AR');
  });
});
