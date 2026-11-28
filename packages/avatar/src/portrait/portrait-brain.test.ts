import type { AvatarPortrait } from '@umbral/schema';
import { avatarPortraitSchema } from '@umbral/schema';
import { describe, expect, it } from 'vitest';
import type { PortraitInput } from './portrait-brain';
import { PortraitBrain } from './portrait-brain';
import { TEMPERAMENTS } from './temperaments';

const crop = (x: number, y: number): { x: number; y: number } => ({ x, y });

const PORTRAIT: AvatarPortrait = avatarPortraitSchema.parse({
  sheetUrl: '/avatars/test.webp',
  sheetWidth: 384,
  sheetHeight: 600,
  frameSize: 384,
  neck: { x: 192, y: 272 },
  eyes: {
    x: 114,
    y: 156,
    width: 156,
    height: 72,
    variants: [crop(0, 388), crop(0, 464), crop(160, 388), crop(160, 464)],
  },
  mouth: {
    x: 158,
    y: 226,
    width: 68,
    height: 40,
    variants: [crop(0, 540), crop(72, 540), crop(144, 540), crop(216, 540)],
  },
  visemes: { closed: null, open: 0, mid: 1, round: 2 },
  gestures: [
    { kind: 'glance', eyes: 0 },
    { kind: 'wink', eyes: 1 },
    { kind: 'grin', eyes: 2, mouth: 3 },
    { kind: 'blink', eyes: 3 },
  ],
  temperament: 'warm',
});

const IDLE: PortraitInput = { mood: 'idle', level: 0, spectrum: null, sampleRate: 48_000 };
const STEP = 1 / 60;

function run(
  brain: PortraitBrain,
  from: number,
  seconds: number,
  input: PortraitInput = IDLE,
  onStep?: (time: number) => void,
): number {
  let time = from;
  for (let elapsed = 0; elapsed < seconds; elapsed += STEP) {
    time += STEP;
    brain.update(time, STEP, input);
    onStep?.(time);
  }
  return time;
}

function speaking(level: number, spectrum: Uint8Array | null = null): PortraitInput {
  return { mood: 'speaking', level, spectrum, sampleRate: 48_000 };
}

function lowVoice(): Uint8Array {
  const spectrum = new Uint8Array(1024);
  for (let index = 0; index < 30; index++) spectrum[index] = 220;
  return spectrum;
}

function shown(mix: { from: number | null; to: number | null; mix: number }): number | null {
  return mix.mix >= 0.5 ? mix.to : mix.from;
}

describe('PortraitBrain', () => {
  it('starts on the base drawing with the head at rest', () => {
    const brain = new PortraitBrain(PORTRAIT, 'cl-valeria');
    expect(brain.rig.eyes.to).toBeNull();
    expect(brain.rig.mouth.to).toBeNull();
    expect(brain.rig.headAngle).toBe(0);
  });

  it('swaps the mouth shape in a blink instead of fading the whole face', () => {
    const brain = new PortraitBrain(PORTRAIT, 'cl-valeria');
    let time = run(brain, 0, 0.3, speaking(0.9, lowVoice()));
    expect(shown(brain.rig.mouth)).toBe(PORTRAIT.visemes.open);
    time = run(brain, time, 0.06, speaking(0));
    time = run(brain, time, 0.2, speaking(0));
    expect(brain.rig.mouth.to).toBe(PORTRAIT.visemes.closed);
    expect(brain.rig.mouth.mix).toBe(1);

    const start = time;
    brain.update(start + 0.02, 0.02, speaking(0.9, lowVoice()));
    expect(brain.rig.mouth.to).toBe(PORTRAIT.visemes.open);
    expect(brain.rig.mouth.mix).toBeLessThan(1);
    brain.update(start + 0.04, 0.02, speaking(0.9, lowVoice()));
    expect(brain.rig.mouth.mix).toBeGreaterThan(0);
    brain.update(start + 0.08, 0.04, speaking(0.9, lowVoice()));
    expect(brain.rig.mouth.mix).toBe(1);
  });

  it('holds each mouth shape for a moment so speech never flickers', () => {
    const brain = new PortraitBrain(PORTRAIT, 'cl-valeria');
    let changes = 0;
    let last: number | null = null;
    run(brain, 0, 3, speaking(0.8), () => {
      if (brain.rig.mouth.to !== last) changes += 1;
      last = brain.rig.mouth.to;
    });
    const fastest = 1 / (TEMPERAMENTS.warm.visemeHold * 0.85);
    expect(changes).toBeGreaterThanOrEqual(6);
    expect(changes).toBeLessThanOrEqual(Math.ceil(3 * fastest) + 1);
  });

  it('drops the jaw with the voice and closes it in silence', () => {
    const brain = new PortraitBrain(PORTRAIT, 'cl-valeria');
    const time = run(brain, 0, 0.4, speaking(1, lowVoice()));
    expect(brain.rig.jaw).toBeGreaterThan(2);
    run(brain, time, 0.5, speaking(0));
    expect(brain.rig.jaw).toBeLessThan(0.2);
  });

  it('makes gestures on its own and returns to the base drawing', () => {
    const brain = new PortraitBrain(PORTRAIT, 'cl-valeria');
    const seen = new Set<string>();
    run(brain, 0, 40, IDLE, () => {
      if (brain.activeGesture) seen.add(brain.activeGesture);
    });
    expect(seen.size).toBeGreaterThanOrEqual(2);

    let time = 40;
    brain.play('glance', time);
    while (brain.activeGesture !== null) time = run(brain, time, STEP);
    run(brain, time, 0.1);
    expect(brain.rig.eyes.to).toBeNull();
  });

  it('tilts the head by deforming the drawing, without swapping features', () => {
    const brain = new PortraitBrain(
      { ...PORTRAIT, gestures: [...PORTRAIT.gestures, { kind: 'tilt' }] },
      'cl-valeria',
    );
    brain.play('tilt', 0);
    let peak = 0;
    run(brain, 0, 0.6, IDLE, () => {
      if (brain.activeGesture === 'tilt') peak = Math.max(peak, Math.abs(brain.rig.headAngle));
    });
    expect(peak).toBeGreaterThan(3);
    expect(brain.rig.eyes.to).toBeNull();
  });

  it('blinks every few seconds for a fraction of a second', () => {
    const brain = new PortraitBrain({ ...PORTRAIT, temperament: 'lively' }, 'cl-amara');
    let blinkFrames = 0;
    let blinks = 0;
    let wasBlinking = false;
    run(brain, 0, 20, { ...IDLE, mood: 'listening' }, () => {
      const blinking = brain.rig.eyes.to === 3;
      if (blinking) blinkFrames += 1;
      if (blinking && !wasBlinking) blinks += 1;
      wasBlinking = blinking;
    });
    expect(blinks).toBeGreaterThanOrEqual(3);
    expect(blinkFrames / blinks).toBeLessThan(12);
  });

  it('is deterministic for the same guide', () => {
    const first = new PortraitBrain(PORTRAIT, 'cl-valeria');
    const second = new PortraitBrain(PORTRAIT, 'cl-valeria');
    run(first, 0, 20);
    run(second, 0, 20);
    expect(first.rig).toEqual(second.rig);
  });

  it('plays its signature gesture on cue', () => {
    const brain = new PortraitBrain(PORTRAIT, 'cl-valeria');
    brain.play('signature', 0);
    expect(brain.activeGesture).toBe(TEMPERAMENTS.warm.signature[0]);
  });

  it('falls back to an available gesture when the signature one does not exist', () => {
    const brain = new PortraitBrain(
      { ...PORTRAIT, temperament: 'precise', gestures: [{ kind: 'glance', eyes: 0 }] },
      'cl-tomas',
    );
    brain.play('signature', 0);
    expect(brain.activeGesture).toBe('glance');
  });

  it('holds a thoughtful look while thinking and leans in while listening', () => {
    const brain = new PortraitBrain(PORTRAIT, 'cl-valeria');
    const time = run(brain, 0, 1, { ...IDLE, mood: 'thinking' });
    expect(brain.rig.eyes.to).toBe(0);
    run(brain, time, 1.5, { ...IDLE, mood: 'listening' });
    expect(brain.rig.headScale).toBeGreaterThan(1.02);
    expect(brain.rig.grow).toBeGreaterThan(1.015);
  });

  it('keeps the figure still with reduced motion but still moves the mouth', () => {
    const brain = new PortraitBrain(PORTRAIT, 'cl-valeria', true);
    brain.play('signature', 0);
    const mouths = new Set<number | null>();
    run(brain, 0, 5, speaking(0.8), () => {
      mouths.add(brain.rig.mouth.to);
      expect(brain.rig.headAngle).toBe(0);
      expect(brain.rig.jaw).toBe(0);
      expect(brain.rig.stretch).toBe(1);
      expect(brain.rig.bodyAngle).toBe(0);
    });
    expect(mouths.size).toBeGreaterThanOrEqual(2);
  });

  it('never moves the figure enough to leave a gap at the frame edge', () => {
    const brain = new PortraitBrain({ ...PORTRAIT, temperament: 'playful' }, 'ma-mateo');
    brain.play('signature', 0.2);
    run(brain, 0, 20, speaking(1, lowVoice()), () => {
      expect(Math.abs(brain.rig.bodyAngle)).toBeLessThan(1);
      expect(Math.abs(brain.rig.headAngle)).toBeLessThan(10);
      expect(brain.rig.grow).toBeGreaterThanOrEqual(1);
      expect(brain.rig.stretch).toBeGreaterThan(0.97);
      expect(brain.rig.stretch).toBeLessThan(1.06);
    });
  });
});
