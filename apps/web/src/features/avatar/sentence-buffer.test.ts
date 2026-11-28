import { describe, expect, it } from 'vitest';
import { SentenceBuffer } from './sentence-buffer';

function feed(chunks: string[]): string[] {
  const buffer = new SentenceBuffer();
  const sentences = chunks.flatMap((chunk) => buffer.push(chunk));
  const rest = buffer.flush();
  return rest ? [...sentences, rest] : sentences;
}

describe('SentenceBuffer', () => {
  it('hands out each sentence as soon as it is complete', () => {
    const buffer = new SentenceBuffer();
    expect(buffer.push('Te cuento rápido: en la sala hay ')).toEqual(['Te cuento rápido:']);
    expect(buffer.push('sofás y butacas. Te des')).toEqual(['en la sala hay sofás y butacas.']);
    expect(buffer.flush()).toBe('Te des');
  });

  it('keeps prices and decimals in one piece', () => {
    expect(feed(['El Sofá Lino cuesta US$ 4.890 y mide 2', '14 cm. ¿Te interesa?'])).toEqual([
      'El Sofá Lino cuesta US$ 4.890 y mide 214 cm.',
      '¿Te interesa?',
    ]);
  });

  it('joins very short fragments with the next sentence', () => {
    expect(feed(['¡Hola! Soy Valeria, tu asesora de diseño. ¿Empezamos?'])).toEqual([
      '¡Hola! Soy Valeria, tu asesora de diseño.',
      '¿Empezamos?',
    ]);
  });

  it('splits list items on line breaks', () => {
    expect(feed(['Te destaco:\n- Sofá Lino a US$ 4.890\n- Butaca Velvet a US$ 1.290'])).toEqual([
      'Te destaco:',
      '- Sofá Lino a US$ 4.890',
      '- Butaca Velvet a US$ 1.290',
    ]);
  });

  it('breaks a very long sentence at a comma so the voice starts sooner', () => {
    const long = `${'palabra '.repeat(30)}, y luego ${'otra '.repeat(10)}fin.`;
    const sentences = feed([long]);
    expect(sentences.length).toBeGreaterThan(1);
    expect(sentences.join(' ').replace(/\s+/g, ' ')).toBe(long.replace(/\s+/g, ' ').trim());
  });

  it('starts the voice with a short first piece of a long real answer streamed word by word', () => {
    const answer =
      'En la sala principal tienes un Sofá Lino de 3 puestos (US$ 4.890), una Butaca Velvet (US$ 1.290), una Mesa de centro Palé (US$ 340) y la Lámpara de techo Aurora (US$ 2.150). Todo está pensado para combinar comodidad, materiales naturales y un toque de elegancia.';
    const words = answer.split(/(?= )/);
    const buffer = new SentenceBuffer();
    const emitted: { piece: string; afterWords: number }[] = [];
    words.forEach((word, index) => {
      for (const piece of buffer.push(word)) emitted.push({ piece, afterWords: index + 1 });
    });
    const rest = buffer.flush();
    const pieces = [...emitted.map((entry) => entry.piece), ...(rest ? [rest] : [])];

    expect(emitted[0]?.piece).toBe(
      'En la sala principal tienes un Sofá Lino de 3 puestos (US$ 4.890),',
    );
    expect(emitted[0]?.afterWords).toBeLessThan(15);
    expect(Math.max(...pieces.map((piece) => piece.length))).toBeLessThan(150);
    expect(pieces.join(' ')).toBe(answer);
  });

  it('returns nothing for empty input', () => {
    expect(feed(['', '  '])).toEqual([]);
  });
});
