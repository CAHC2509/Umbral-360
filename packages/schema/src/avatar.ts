import { z } from 'zod';
import { hexColorSchema, idSchema, localizedTextSchema } from './common';
import { assetUrlSchema } from './url';

export const voiceSchema = z.object({
  es: z.string().min(1),
  en: z.string().min(1),
});

export const HAIR_STYLES = ['short', 'bob', 'bun', 'long', 'curly', 'buzz'] as const;

export const avatarLookSchema = z.object({
  skin: hexColorSchema,
  hair: hexColorSchema,
  hairStyle: z.enum(HAIR_STYLES),
  outfit: hexColorSchema,
});
export type AvatarLook = z.infer<typeof avatarLookSchema>;

export const PORTRAIT_GESTURES = ['glance', 'wink', 'grin', 'tilt', 'blink'] as const;
export type PortraitGesture = (typeof PORTRAIT_GESTURES)[number];

export const PORTRAIT_TEMPERAMENTS = [
  'warm',
  'precise',
  'lively',
  'scholarly',
  'playful',
  'reflective',
] as const;
export type PortraitTemperament = (typeof PORTRAIT_TEMPERAMENTS)[number];

export const MAX_PORTRAIT_VARIANTS = 12;
export const MAX_PORTRAIT_SHEET = 2048;

const pixelSchema = z.number().int().nonnegative().max(MAX_PORTRAIT_SHEET);
const variantIndexSchema = z
  .number()
  .int()
  .nonnegative()
  .max(MAX_PORTRAIT_VARIANTS - 1);

export const portraitLayerSchema = z.object({
  x: pixelSchema,
  y: pixelSchema,
  width: pixelSchema.min(1),
  height: pixelSchema.min(1),
  variants: z
    .array(z.object({ x: pixelSchema, y: pixelSchema }))
    .min(1)
    .max(MAX_PORTRAIT_VARIANTS),
});
export type PortraitLayer = z.infer<typeof portraitLayerSchema>;

export const PORTRAIT_LAYERS = ['eyes', 'mouth'] as const;
export type PortraitLayerName = (typeof PORTRAIT_LAYERS)[number];

export const portraitGestureSchema = z.object({
  kind: z.enum(PORTRAIT_GESTURES),
  eyes: variantIndexSchema.optional(),
  mouth: variantIndexSchema.optional(),
});
export type PortraitGestureCue = z.infer<typeof portraitGestureSchema>;

const visemeSchema = variantIndexSchema.nullable();

export const avatarPortraitSchema = z
  .object({
    sheetUrl: assetUrlSchema,
    sheetWidth: pixelSchema.min(1),
    sheetHeight: pixelSchema.min(1),
    frameSize: pixelSchema.min(1),
    neck: z.object({ x: z.number().nonnegative(), y: z.number().nonnegative() }),
    eyes: portraitLayerSchema,
    mouth: portraitLayerSchema,
    visemes: z.object({
      closed: visemeSchema,
      open: visemeSchema,
      mid: visemeSchema,
      round: visemeSchema,
    }),
    gestures: z.array(portraitGestureSchema).max(PORTRAIT_GESTURES.length),
    temperament: z.enum(PORTRAIT_TEMPERAMENTS),
  })
  .refine(
    (portrait) =>
      [
        ...Object.values(portrait.visemes).map((index) => [portrait.mouth, index] as const),
        ...portrait.gestures.flatMap((gesture) => [
          [portrait.eyes, gesture.eyes ?? null] as const,
          [portrait.mouth, gesture.mouth ?? null] as const,
        ]),
      ].every(([layer, index]) => index === null || index < layer.variants.length),
    'Every viseme and gesture must point at an existing variant',
  )
  .refine(
    (portrait) =>
      [portrait.eyes, portrait.mouth].every(
        (layer) =>
          layer.x + layer.width <= portrait.frameSize &&
          layer.y + layer.height <= portrait.frameSize &&
          layer.variants.every(
            (variant) =>
              variant.x + layer.width <= portrait.sheetWidth &&
              variant.y + layer.height <= portrait.sheetHeight,
          ),
      ) && portrait.frameSize <= Math.min(portrait.sheetWidth, portrait.sheetHeight),
    'Every layer must fit inside the frame and the sheet',
  );
export type AvatarPortrait = z.infer<typeof avatarPortraitSchema>;

export const avatarSchema = z.object({
  id: idSchema,
  tenantId: idSchema,
  name: z.string().min(1).max(32),
  role: localizedTextSchema,
  persona: localizedTextSchema,
  greeting: localizedTextSchema,
  voice: voiceSchema,
  modelUrl: assetUrlSchema,
  portraitUrl: assetUrlSchema,
  color: hexColorSchema,
  look: avatarLookSchema.optional(),
  portrait: avatarPortraitSchema.optional(),
});
export type Avatar = z.infer<typeof avatarSchema>;
