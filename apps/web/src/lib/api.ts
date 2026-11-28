import { readServerSentEvents } from '@umbral/ai/sse';
import type { ChatEvent, ChatRequest, Locale, TourDocument } from '@umbral/schema';
import { chatEventSchema, tourDocumentSchema } from '@umbral/schema';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '';

async function failure(response: Response): Promise<ApiError> {
  const body = (await response.json().catch(() => null)) as {
    error?: { code?: string; message?: string };
  } | null;
  return new ApiError(
    response.status,
    body?.error?.code ?? 'http_error',
    body?.error?.message ?? response.statusText,
  );
}

export async function fetchPublishedTour(
  tenant: string,
  tour: string,
  signal?: AbortSignal,
): Promise<TourDocument> {
  const response = await fetch(
    `${API_BASE}/api/v1/tours/${encodeURIComponent(tenant)}/${encodeURIComponent(tour)}`,
    {
      ...(signal ? { signal } : {}),
    },
  );
  if (!response.ok) throw await failure(response);
  return tourDocumentSchema.parse(await response.json());
}

export async function streamChat(
  request: ChatRequest,
  onEvent: (event: ChatEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(`${API_BASE}/api/v1/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(request),
    ...(signal ? { signal } : {}),
  });
  if (!response.ok || !response.body) throw await failure(response);
  for await (const data of readServerSentEvents(response.body)) {
    const parsed = chatEventSchema.safeParse(JSON.parse(data));
    if (parsed.success) onEvent(parsed.data);
  }
}

export type ApiHealth = { ok: boolean; data: string; speech: string; llm: string };

export async function fetchHealth(): Promise<ApiHealth> {
  const response = await fetch(`${API_BASE}/api/health`);
  if (!response.ok) throw await failure(response);
  return (await response.json()) as ApiHealth;
}

export async function transcribe(audio: Blob, locale: Locale): Promise<string> {
  const form = new FormData();
  form.set('audio', audio, 'question.webm');
  form.set('locale', locale);
  const response = await fetch(`${API_BASE}/api/v1/stt`, { method: 'POST', body: form });
  if (!response.ok) throw await failure(response);
  return ((await response.json()) as { text: string }).text;
}

export async function synthesize(
  text: string,
  voice: string,
  locale: Locale,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  const response = await fetch(`${API_BASE}/api/v1/tts`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text, voice, locale }),
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) throw await failure(response);
  return response.arrayBuffer();
}
