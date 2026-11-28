import type { PortraitGesture, PortraitTemperament } from '@umbral/schema';

export type Range = readonly [min: number, max: number];

export type Temperament = {
  gestureEvery: Range;
  gestureHold: Range;
  blinkEvery: Range;
  preferences: Partial<Record<PortraitGesture, number>>;
  holdScale: Partial<Record<PortraitGesture, number>>;
  signature: readonly PortraitGesture[];
  thinking: readonly PortraitGesture[];
  visemeHold: number;
  headStiffness: number;
  headDamping: number;
  tiltDegrees: number;
  nod: number;
  breathePeriod: number;
  breatheDepth: number;
  swayPeriod: number;
  swayDegrees: number;
  talkLift: number;
  hop: number;
};

const QUICK_BLINK = 0.3;

export const TEMPERAMENTS: Record<PortraitTemperament, Temperament> = {
  warm: {
    gestureEvery: [4, 8],
    gestureHold: [0.9, 1.6],
    blinkEvery: [2.8, 5.5],
    preferences: { glance: 3, grin: 2, tilt: 2, wink: 1, blink: 1 },
    holdScale: { blink: QUICK_BLINK, wink: 0.7 },
    signature: ['wink', 'grin', 'glance'],
    thinking: ['glance', 'tilt'],
    visemeHold: 0.09,
    headStiffness: 90,
    headDamping: 0.55,
    tiltDegrees: 5,
    nod: 1,
    breathePeriod: 4.2,
    breatheDepth: 0.012,
    swayPeriod: 7,
    swayDegrees: 1.2,
    talkLift: 0.012,
    hop: 0.02,
  },
  precise: {
    gestureEvery: [7, 12],
    gestureHold: [0.8, 1.3],
    blinkEvery: [3.5, 6],
    preferences: { tilt: 2, glance: 3, blink: 1 },
    holdScale: { blink: QUICK_BLINK },
    signature: ['tilt', 'glance'],
    thinking: ['glance', 'tilt'],
    visemeHold: 0.1,
    headStiffness: 120,
    headDamping: 0.85,
    tiltDegrees: 3.5,
    nod: 0.55,
    breathePeriod: 4.8,
    breatheDepth: 0.008,
    swayPeriod: 9,
    swayDegrees: 0.6,
    talkLift: 0.006,
    hop: 0.01,
  },
  lively: {
    gestureEvery: [2.5, 5],
    gestureHold: [0.5, 1],
    blinkEvery: [2.2, 4.5],
    preferences: { glance: 3, blink: 2, grin: 2, wink: 2, tilt: 1 },
    holdScale: { blink: QUICK_BLINK },
    signature: ['glance', 'wink', 'grin'],
    thinking: ['glance'],
    visemeHold: 0.075,
    headStiffness: 130,
    headDamping: 0.42,
    tiltDegrees: 6,
    nod: 1.3,
    breathePeriod: 3.4,
    breatheDepth: 0.014,
    swayPeriod: 5,
    swayDegrees: 1.6,
    talkLift: 0.016,
    hop: 0.03,
  },
  scholarly: {
    gestureEvery: [6, 10],
    gestureHold: [1, 1.8],
    blinkEvery: [3, 6],
    preferences: { tilt: 3, glance: 2, wink: 1, blink: 1 },
    holdScale: { blink: QUICK_BLINK, wink: 0.7 },
    signature: ['wink', 'tilt'],
    thinking: ['glance', 'tilt'],
    visemeHold: 0.1,
    headStiffness: 80,
    headDamping: 0.7,
    tiltDegrees: 4.5,
    nod: 0.65,
    breathePeriod: 4.6,
    breatheDepth: 0.01,
    swayPeriod: 8,
    swayDegrees: 0.9,
    talkLift: 0.008,
    hop: 0.012,
  },
  playful: {
    gestureEvery: [3, 6],
    gestureHold: [0.6, 1.2],
    blinkEvery: [2.5, 5],
    preferences: { wink: 3, tilt: 3, grin: 2, glance: 1 },
    holdScale: { blink: QUICK_BLINK, wink: 0.8 },
    signature: ['wink', 'tilt'],
    thinking: ['tilt', 'glance'],
    visemeHold: 0.08,
    headStiffness: 110,
    headDamping: 0.38,
    tiltDegrees: 7,
    nod: 1.4,
    breathePeriod: 3.6,
    breatheDepth: 0.014,
    swayPeriod: 5.5,
    swayDegrees: 1.8,
    talkLift: 0.018,
    hop: 0.035,
  },
  reflective: {
    gestureEvery: [8, 13],
    gestureHold: [1.4, 2.4],
    blinkEvery: [3.5, 7],
    preferences: { blink: 3, glance: 2, tilt: 1 },
    holdScale: {},
    signature: ['blink', 'glance'],
    thinking: ['glance', 'blink'],
    visemeHold: 0.11,
    headStiffness: 60,
    headDamping: 0.8,
    tiltDegrees: 4,
    nod: 0.5,
    breathePeriod: 5.4,
    breatheDepth: 0.01,
    swayPeriod: 10,
    swayDegrees: 0.8,
    talkLift: 0.007,
    hop: 0.01,
  },
};
