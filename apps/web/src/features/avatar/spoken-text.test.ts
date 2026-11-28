import { describe, expect, it } from 'vitest';
import { toSpokenText } from './spoken-text';

describe('toSpokenText', () => {
  it('reads Spanish prices as an amount followed by the currency name', () => {
    expect(toSpokenText('Sofá Lino 3 puestos (US$ 4.890), Mesa Palé (US$ 340).', 'es')).toBe(
      'Sofá Lino 3 puestos (4890 dólares), Mesa Palé (340 dólares).',
    );
  });

  it('handles the non-breaking space that Intl puts after the symbol', () => {
    expect(toSpokenText('Precio: US$ 1.290.', 'es')).toBe('Precio: 1290 dólares.');
  });

  it('uses the singular for one unit', () => {
    expect(toSpokenText('Cuesta US$ 1', 'es')).toBe('Cuesta 1 dólar');
  });

  it('reads English prices and units', () => {
    expect(toSpokenText('Price: $4,890. Width 214 cm.', 'en')).toBe(
      'Price: 4890 dollars. Width 214 centimeters.',
    );
  });

  it('spells out units in Spanish', () => {
    expect(toSpokenText('ancho 214 cm, fondo 92cm', 'es')).toBe(
      'ancho 214 centímetros, fondo 92 centímetros',
    );
  });

  it('leaves text without prices or units untouched', () => {
    expect(toSpokenText('¡Hola! ¿Por dónde empezamos?', 'es')).toBe('¡Hola! ¿Por dónde empezamos?');
  });
});
