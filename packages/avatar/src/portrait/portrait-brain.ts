import type { AvatarPortrait, PortraitGesture, PortraitGestureCue } from '@umbral/schema';
import type { AvatarMood } from '../rig';
import type { Range, Temperament } from './temperaments';
import { TEMPERAMENTS } from './temperaments';

export type PortraitInput = {
  mood: AvatarMood;
  level: number;
  spectrum: Uint8Array | null;
  sampleRate: number;
};

export type LayerMix = { from: number | null; to: number | null; mix: number };

export type PortraitRig = {
  eyes: LayerMix;
  mouth: LayerMix;
  jaw: number;
  headAngle: number;
  headX: number;
  headY: number;
  headScale: number;
  bodyAngle: number;
  grow: number;
  stretch: number;
  breath: number;
};

type Viseme = 'closed' | 'open' | 'mid' | 'round';

const SILENCE = 0.04;
const SYLLABLES_PER_SECOND = 7;
const LAYER_SWAP_SECONDS = 0.05;
const BLINK_SECONDS: Range = [0.11, 0.16];
const FIRST_GESTURE_DELAY = 1.2;
const FIRST_BLINK_DELAY = 1.6;
const LEAN_SPEED = 6;
const LEAN_GROW = 0.025;
const LEAN_SCALE = 0.03;
const LEAN_TILT = 2;
const GLANCE_SHIFT = 3;
const GLANCE_TILT_SHARE = 0.35;
const ACCENT_TILT_SHARE = 0.3;
const GRIN_SCALE = 0.012;
const BODY_SWAY_SHARE = 0.35;
const NOD_KICK = 16;
const GESTURE_SQUASH = 0.35;
const HOP_KICK = 2.4;
const JAW_PIXELS = 0.013;
const JAW_STIFFNESS = 900;
const JAW_DAMPING = 0.9;
const BODY_STIFFNESS = 160;
const BODY_DAMPING = 0.45;
const MAX_STEP = 1 / 240;
const REDUCED_MOTION_SLOWDOWN = 2;
const OPENNESS: Record<Viseme, number> = { closed: 0, open: 1, mid: 0.55, round: 0.7 };
const LOW_BAND: Range = [80, 700];
const HIGH_BAND: Range = [2000, 5000];

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index++) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function bandAverage(spectrum: Uint8Array, sampleRate: number, band: Range): number {
  const binHz = sampleRate / 2 / spectrum.length;
  const start = Math.max(0, Math.floor(band[0] / binHz));
  const end = Math.min(spectrum.length - 1, Math.ceil(band[1] / binHz));
  let sum = 0;
  for (let index = start; index <= end; index++) sum += spectrum[index] ?? 0;
  return sum / Math.max(1, end - start + 1);
}

class LayerSwitch {
  readonly state: LayerMix = { from: null, to: null, mix: 1 };
  private startedAt = Number.NEGATIVE_INFINITY;

  get shown(): number | null {
    return this.state.mix >= 0.5 ? this.state.to : this.state.from;
  }

  set(target: number | null, time: number): void {
    if (target === this.state.to) return;
    this.state.from = this.shown;
    this.state.to = target;
    this.startedAt = time;
    this.state.mix = 0;
  }

  update(time: number): void {
    this.state.mix = clamp01((time - this.startedAt) / LAYER_SWAP_SECONDS);
  }
}

class Spring {
  velocity = 0;
  target: number;

  constructor(public value: number) {
    this.target = value;
  }

  step(seconds: number, stiffness: number, damping: number): void {
    const steps = Math.max(1, Math.ceil(seconds / MAX_STEP));
    const step = seconds / steps;
    const friction = 2 * damping * Math.sqrt(stiffness);
    for (let index = 0; index < steps; index++) {
      this.velocity += (stiffness * (this.target - this.value) - friction * this.velocity) * step;
      this.value += this.velocity * step;
    }
  }

  snap(): void {
    this.value = this.target;
    this.velocity = 0;
  }
}

export class PortraitBrain {
  readonly rig: PortraitRig;
  private readonly temperament: Temperament;
  private readonly eyes = new LayerSwitch();
  private readonly mouth = new LayerSwitch();
  private readonly jaw = new Spring(0);
  private readonly headAngle = new Spring(0);
  private readonly headX = new Spring(0);
  private readonly headY = new Spring(0);
  private readonly headScale = new Spring(1);
  private readonly stretch = new Spring(1);
  private readonly blinkCue: PortraitGestureCue | null;
  private state = 0;
  private active: { cue: PortraitGestureCue; endsAt: number; side: number } | null = null;
  private lastKind: PortraitGesture | null = null;
  private nextGestureAt: number;
  private nextBlinkAt: number;
  private blinkUntil = Number.NEGATIVE_INFINITY;
  private viseme: Viseme = 'closed';
  private nextVisemeAt = 0;
  private thinkingSide = 1;
  private lean = 0;
  private readonly swayPhase: number;

  constructor(
    private readonly portrait: AvatarPortrait,
    seed: string,
    private readonly reducedMotion = false,
  ) {
    this.state = hashSeed(seed) || 1;
    this.temperament = TEMPERAMENTS[portrait.temperament];
    this.blinkCue = this.find('blink');
    this.swayPhase = this.random() * Math.PI * 2;
    this.nextGestureAt = FIRST_GESTURE_DELAY + this.between(this.temperament.gestureEvery) / 2;
    this.nextBlinkAt = FIRST_BLINK_DELAY + this.between(this.temperament.blinkEvery) / 2;
    this.rig = {
      eyes: this.eyes.state,
      mouth: this.mouth.state,
      jaw: 0,
      headAngle: 0,
      headX: 0,
      headY: 0,
      headScale: 1,
      bodyAngle: 0,
      grow: 1,
      stretch: 1,
      breath: 0,
    };
  }

  get activeGesture(): PortraitGesture | null {
    return this.active?.cue.kind ?? null;
  }

  play(kind: PortraitGesture | 'signature', time: number): void {
    const cue =
      kind === 'signature' ? this.firstAvailable(this.temperament.signature) : this.find(kind);
    if (!this.reducedMotion) this.stretch.velocity += HOP_KICK * this.temperament.hop * 10;
    if (cue) this.startGesture(cue, time);
  }

  update(time: number, deltaSeconds: number, input: PortraitInput): void {
    const speaking = input.mood === 'speaking';
    const thinking = input.mood === 'thinking';
    const listening = input.mood === 'listening';
    const level = speaking ? clamp01(input.level) : 0;

    if (speaking || thinking) this.endGesture(time);
    else this.scheduleGestures(time, listening);
    const thinkingCue = thinking ? this.firstAvailable(this.temperament.thinking) : null;
    this.scheduleBlink(time);

    const blinkEyes = time < this.blinkUntil ? this.blinkCue?.eyes : undefined;
    const lookCue = this.active?.cue ?? thinkingCue;
    this.eyes.set(blinkEyes ?? lookCue?.eyes ?? null, time);

    if (speaking) this.speak(time, input, level);
    else {
      this.viseme = 'closed';
      this.mouth.set(this.active?.cue.mouth ?? null, time);
      this.jaw.target = 0;
    }
    this.eyes.update(time);
    this.mouth.update(time);

    this.lean += ((listening ? 1 : 0) - this.lean) * (1 - Math.exp(-LEAN_SPEED * deltaSeconds));
    this.aimHead(time, thinking, thinkingCue);
    this.moveBody(time, deltaSeconds, level);
  }

  private speak(time: number, input: PortraitInput, level: number): void {
    const onset = this.viseme === 'closed' && level >= SILENCE;
    if (onset || time >= this.nextVisemeAt) {
      const next = level < SILENCE ? 'closed' : this.pickViseme(time, input, level);
      if (next !== 'closed' && this.viseme === 'closed' && !this.reducedMotion)
        this.headY.velocity += NOD_KICK * this.temperament.nod;
      this.viseme = next;
      this.nextVisemeAt = time + this.temperament.visemeHold * (0.85 + this.random() * 0.3);
    }
    this.mouth.set(this.portrait.visemes[this.viseme], time);
    this.jaw.target = OPENNESS[this.viseme] * clamp01(level * 1.2);
  }

  private pickViseme(time: number, input: PortraitInput, level: number): Viseme {
    if (!input.spectrum) {
      const syllable = Math.floor(time * SYLLABLES_PER_SECOND);
      const shape = Math.imul(syllable + 1, 2654435761) >>> 30;
      return shape <= 1 ? 'open' : shape === 2 ? 'mid' : 'round';
    }
    const low = bandAverage(input.spectrum, input.sampleRate, LOW_BAND);
    const high = bandAverage(input.spectrum, input.sampleRate, HIGH_BAND);
    const total = low + high + 1;
    const lowShare = low / total;
    const highShare = high / total;
    const open = level * clamp01(0.35 + lowShare * 0.9);
    const mid = level * clamp01((highShare - 0.18) * 3);
    const round = level * clamp01((0.3 - highShare) * 2.4) * 0.8;
    if (open >= mid && open >= round) return 'open';
    return mid >= round ? 'mid' : 'round';
  }

  private aimHead(time: number, thinking: boolean, thinkingCue: PortraitGestureCue | null): void {
    const temperament = this.temperament;
    const sway =
      Math.sin((Math.PI * 2 * time) / temperament.swayPeriod + this.swayPhase) *
      temperament.swayDegrees;
    const kind = this.active?.cue.kind ?? (thinking ? thinkingCue?.kind : null) ?? null;
    const side = this.active?.side ?? this.thinkingSide;
    let tilt = 0;
    let shift = 0;
    if (kind === 'tilt') tilt = temperament.tiltDegrees;
    else if (kind === 'glance') {
      tilt = temperament.tiltDegrees * GLANCE_TILT_SHARE;
      shift = GLANCE_SHIFT;
    } else if (kind === 'wink' || kind === 'grin')
      tilt = temperament.tiltDegrees * ACCENT_TILT_SHARE;

    this.headAngle.target = sway + side * tilt + this.lean * LEAN_TILT * side;
    this.headX.target = side * shift;
    this.headY.target = 0;
    this.headScale.target = 1 + this.lean * LEAN_SCALE + (kind === 'grin' ? GRIN_SCALE : 0);
  }

  private moveBody(time: number, deltaSeconds: number, level: number): void {
    const temperament = this.temperament;
    const rig = this.rig;
    const breath =
      Math.sin((Math.PI * 2 * time) / temperament.breathePeriod) * temperament.breatheDepth;
    this.stretch.target = 1 + breath * 0.6 + temperament.talkLift * level;

    if (this.reducedMotion) {
      this.holdStill(this.headAngle, 0);
      this.holdStill(this.headX, 0);
      this.holdStill(this.headY, 0);
      this.holdStill(this.headScale, 1 + this.lean * LEAN_SCALE);
      this.holdStill(this.jaw, 0);
      this.holdStill(this.stretch, 1);
      rig.bodyAngle = 0;
      rig.breath = 0;
    } else {
      const stiffness = temperament.headStiffness;
      const damping = temperament.headDamping;
      this.headAngle.step(deltaSeconds, stiffness, damping);
      this.headX.step(deltaSeconds, stiffness, damping);
      this.headY.step(deltaSeconds, stiffness * 2.2, damping);
      this.headScale.step(deltaSeconds, stiffness, damping);
      this.jaw.step(deltaSeconds, JAW_STIFFNESS, JAW_DAMPING);
      this.stretch.step(deltaSeconds, BODY_STIFFNESS, BODY_DAMPING);
      rig.bodyAngle =
        Math.sin((Math.PI * 2 * time) / temperament.swayPeriod + this.swayPhase) *
        temperament.swayDegrees *
        BODY_SWAY_SHARE;
      rig.breath = breath;
    }

    rig.jaw = Math.max(0, this.jaw.value) * JAW_PIXELS * this.portrait.frameSize;
    rig.headAngle = this.headAngle.value;
    rig.headX = this.headX.value;
    rig.headY = this.headY.value;
    rig.headScale = this.headScale.value;
    rig.grow = 1 + this.lean * LEAN_GROW;
    rig.stretch = this.stretch.value;
  }

  private holdStill(spring: Spring, value: number): void {
    spring.target = value;
    spring.snap();
  }

  private scheduleBlink(time: number): void {
    if (!this.blinkCue || time < this.nextBlinkAt) return;
    if (this.active?.cue.eyes !== undefined) {
      this.nextBlinkAt = time + this.between(this.temperament.blinkEvery) / 2;
      return;
    }
    this.blinkUntil = time + this.between(BLINK_SECONDS);
    this.nextBlinkAt = time + this.between(this.temperament.blinkEvery);
  }

  private scheduleGestures(time: number, listening: boolean): void {
    if (this.active && time >= this.active.endsAt) this.endGesture(time);
    if (this.active || listening || time < this.nextGestureAt) return;
    const cue = this.pickGesture();
    if (!cue) {
      this.nextGestureAt = time + this.nextInterval();
      return;
    }
    this.startGesture(cue, time);
  }

  private startGesture(cue: PortraitGestureCue, time: number): void {
    const hold = this.between(this.temperament.gestureHold) * this.holdScale(cue.kind);
    const side = this.random() < 0.5 ? -1 : 1;
    this.active = { cue, endsAt: time + hold, side };
    this.thinkingSide = side;
    if (!this.reducedMotion) this.stretch.velocity -= GESTURE_SQUASH * this.temperament.hop * 10;
  }

  private endGesture(time: number): void {
    if (!this.active) return;
    this.lastKind = this.active.cue.kind;
    this.active = null;
    this.nextGestureAt = time + this.nextInterval();
  }

  private nextInterval(): number {
    return (
      this.between(this.temperament.gestureEvery) *
      (this.reducedMotion ? REDUCED_MOTION_SLOWDOWN : 1)
    );
  }

  private holdScale(kind: PortraitGesture): number {
    return this.temperament.holdScale[kind] ?? 1;
  }

  private pickGesture(): PortraitGestureCue | null {
    const gestures = this.portrait.gestures;
    let total = 0;
    for (const gesture of gestures) total += this.preference(gesture.kind);
    if (total <= 0) return null;
    let roll = this.random() * total;
    for (const gesture of gestures) {
      roll -= this.preference(gesture.kind);
      if (roll <= 0) return gesture;
    }
    return null;
  }

  private preference(kind: PortraitGesture): number {
    const weight = this.temperament.preferences[kind] ?? 0;
    return kind === this.lastKind && this.portrait.gestures.length > 1 ? 0 : weight;
  }

  private find(kind: PortraitGesture): PortraitGestureCue | null {
    return this.portrait.gestures.find((gesture) => gesture.kind === kind) ?? null;
  }

  private firstAvailable(kinds: readonly PortraitGesture[]): PortraitGestureCue | null {
    for (const kind of kinds) {
      const gesture = this.find(kind);
      if (gesture) return gesture;
    }
    return this.portrait.gestures[0] ?? null;
  }

  private between([min, max]: Range): number {
    return min + (max - min) * this.random();
  }

  private random(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let value = this.state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }
}
