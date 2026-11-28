import { z } from 'zod';
import { idSchema, localeSchema } from './common';

export const MAX_CHAT_MESSAGE_LENGTH = 600;
export const MAX_CHAT_HISTORY = 12;

export const chatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(4000),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const chatRequestSchema = z.object({
  tenantSlug: z.string().min(1),
  tourSlug: z.string().min(1),
  version: z.number().int().positive(),
  sceneId: idSchema,
  avatarId: idSchema,
  locale: localeSchema,
  selectedProductIds: z.array(idSchema).max(4),
  lookingAt: z.object({ yaw: z.number(), pitch: z.number() }).optional(),
  messages: z
    .array(chatMessageSchema)
    .min(1)
    .max(MAX_CHAT_HISTORY)
    .refine((messages) => messages.at(-1)?.role === 'user', 'Last message must be from the user')
    .refine(
      (messages) => (messages.at(-1)?.content.length ?? 0) <= MAX_CHAT_MESSAGE_LENGTH,
      `Question must be at most ${MAX_CHAT_MESSAGE_LENGTH} characters`,
    ),
});
export type ChatRequest = z.infer<typeof chatRequestSchema>;

export const chatUsageSchema = z.object({
  provider: z.string(),
  model: z.string(),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  latencyMs: z.number().nonnegative(),
  firstTokenMs: z.number().nonnegative(),
  costUsd: z.number().nonnegative(),
});
export type ChatUsage = z.infer<typeof chatUsageSchema>;

export const chatEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string() }),
  z.object({ type: z.literal('tool'), name: z.string() }),
  z.object({ type: z.literal('navigate'), sceneId: idSchema }),
  z.object({
    type: z.literal('done'),
    usage: chatUsageSchema,
    missingInfo: z.boolean(),
    sources: z.array(idSchema),
  }),
  z.object({ type: z.literal('error'), code: z.string(), message: z.string() }),
]);
export type ChatEvent = z.infer<typeof chatEventSchema>;
