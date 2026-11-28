import { describe, expect, it } from 'vitest';
import { pickVoice, timbreOf } from './voice-picker';

const EDGE_VOICES = [
  { name: 'Microsoft Helena - Spanish (Spain)', lang: 'es-ES' },
  { name: 'Microsoft Pablo - Spanish (Spain)', lang: 'es-ES' },
  { name: 'Microsoft Elvira Online (Natural) - Spanish (Spain)', lang: 'es-ES' },
  { name: 'Microsoft Salome Online (Natural) - Spanish (Colombia)', lang: 'es-CO' },
  { name: 'Microsoft Gonzalo Online (Natural) - Spanish (Colombia)', lang: 'es-CO' },
  { name: 'Microsoft Jenny Online (Natural) - English (United States)', lang: 'en-US' },
  { name: 'Microsoft Guy Online (Natural) - English (United States)', lang: 'en-US' },
  { name: 'Microsoft Zira - English (United States)', lang: 'en-US' },
];

describe('timbreOf', () => {
  it('reads the timbre of the Aura voice assigned to a guide', () => {
    expect(timbreOf('aura-2-celeste-es')).toBe('feminine');
    expect(timbreOf('aura-2-nestor-es')).toBe('masculine');
    expect(timbreOf('custom-voice')).toBeNull();
  });
});

describe('pickVoice', () => {
  it('prefers natural voices from Latin America with the guide timbre', () => {
    expect(pickVoice(EDGE_VOICES, 'es', 'aura-2-celeste-es')?.name).toContain('Salome');
    expect(pickVoice(EDGE_VOICES, 'es', 'aura-2-nestor-es')?.name).toContain('Gonzalo');
  });

  it('picks English natural voices for English guides', () => {
    expect(pickVoice(EDGE_VOICES, 'en', 'aura-2-orion-en')?.name).toContain('Guy');
    expect(pickVoice(EDGE_VOICES, 'en', 'aura-2-thalia-en')?.name).toContain('Jenny');
  });

  it('falls back to a local voice with the right timbre when no natural voice exists', () => {
    const local = EDGE_VOICES.filter((voice) => !voice.name.includes('Natural'));
    expect(pickVoice(local, 'es', 'aura-2-sirio-es')?.name).toContain('Pablo');
    expect(pickVoice(local, 'es', 'aura-2-diana-es')?.name).toContain('Helena');
  });

  it('returns null when the browser has no voice for the language', () => {
    expect(pickVoice([{ name: 'Microsoft Zira', lang: 'en-US' }], 'es', 'aura-2-diana-es')).toBe(
      null,
    );
  });
});
