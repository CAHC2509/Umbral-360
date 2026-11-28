import { describe, expect, it } from 'vitest';
import { toSpokenText } from './spoken-text';

describe('toSpokenText', () => {
  it('reads Spanish prices as an amount followed by the currency name', () => {
    expect(toSpokenText('Sofá Lino 3 puestos (US$ 4.890), Mesa Palé (US$ 340).', 'es')).toBe(
      'Sofá Lino 3 puestos (4890 dólares), Mesa Palé (340 dólares).',
    );
  });

  it('handles the non-breaking space that Intl puts after the symbol', () => {
    expect(toSpokenText('Precio: US$\u00a01.290.', 'es')).toBe('Precio: 1290 dólares.');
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

  it('reads thousands written with spaces as one amount', () => {
    expect(toSpokenText('Cuesta US$ 4 890 y la otra US$ 1\u202f290.', 'es')).toBe(
      'Cuesta 4890 dólares y la otra 1290 dólares.',
    );
  });

  it('reads the multiplication sign between measures', () => {
    expect(toSpokenText('214 cm × 92 cm', 'es')).toBe('214 centímetros por 92 centímetros');
    expect(toSpokenText('214 cm × 92 cm', 'en')).toBe('214 centimeters by 92 centimeters');
  });

  it('leaves text without prices or units untouched', () => {
    expect(toSpokenText('¡Hola! ¿Por dónde empezamos?', 'es')).toBe('¡Hola! ¿Por dónde empezamos?');
  });
});
