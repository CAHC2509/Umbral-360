import type { ChatMessage } from '@umbral/schema';
import { MAX_CHAT_HISTORY } from '@umbral/schema';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../i18n/use-locale';
import { ApiError, fetchHealth, streamChat } from '../../lib/api';
import { track } from '../../lib/observability';
import { useTourStoreApi } from '../tour/tour-store';
import { useViewer } from '../tour/viewer-context';
import type { SpeechStream } from './speech-output';
import { SpeechOutput } from './speech-output';

const nextId = (): string => crypto.randomUUID();

export function useAvatarChat(): {
  ask: (question: string) => void;
  stopSpeaking: () => void;
  speech: SpeechOutput;
} {
  const store = useTourStoreApi();
  const viewer = useViewer();
  const { locale } = useLocale();
  const { t } = useTranslation();
  const [speech] = useState(() => new SpeechOutput());
  const abortRef = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      speech.dispose();
    },
    [speech],
  );

  useEffect(
    () =>
      store.subscribe((state, previous) => {
        if (!state.muted || previous.muted) return;
        speech.stop();
        state.setVoice('idle');
      }),
    [store, speech],
  );

  useEffect(() => {
    let active = true;
    void fetchHealth()
      .then((health) => {
        if (active) speech.setServerVoice(health.speech.includes('aura'));
      })
      .catch(() => {
        if (active) speech.setServerVoice(false);
      });
    return () => {
      active = false;
    };
  }, [speech]);

  const ask = useCallback(
    (question: string) => {
      const text = question.trim();
      const state = store.getState();
      const avatar = state.doc.avatars.find((candidate) => candidate.id === state.avatarId);
      if (!text || !avatar) return;

      abortRef.current?.abort();
      speech.stop();
      const abort = new AbortController();
      abortRef.current = abort;

      const history: ChatMessage[] = state.chat
        .filter((entry) => entry.status === 'done' && entry.text.length > 0)
        .map((entry) => ({ role: entry.role, content: entry.text }));
      const messages = [...history, { role: 'user' as const, content: text }].slice(
        -MAX_CHAT_HISTORY,
      );
      if (messages[0]?.role === 'assistant') messages.shift();

      const answerId = nextId();
      state.pushEntry({ id: nextId(), role: 'user', text, status: 'done' });
      state.pushEntry({ id: answerId, role: 'assistant', text: '', status: 'streaming' });
      state.setVoice('thinking');
      let voiceStream: SpeechStream | null = null;
      state.setDockOpen(true);

      const view = viewer?.getView();
      void streamChat(
        {
          tenantSlug: state.doc.tenant.slug,
          tourSlug: state.doc.tour.slug,
          version: state.doc.version,
          sceneId: state.navigation.sceneId,
          avatarId: avatar.id,
          locale,
          selectedProductIds: state.selected,
          ...(view ? { lookingAt: { yaw: view.yaw, pitch: view.pitch } } : {}),
          messages,
        },
        (event) => {
          const current = store.getState();
          if (event.type === 'text') {
            current.appendToEntry(answerId, event.text);
            if (!current.muted && !abort.signal.aborted) {
              voiceStream ??= speech.stream(avatar.voice[locale], locale, {
                onStart: () => {
                  if (abortRef.current === abort) store.getState().setVoice('speaking');
                },
              });
              voiceStream.push(event.text);
            }
          }
          if (event.type === 'navigate' && event.sceneId !== current.navigation.sceneId) {
            current.goToScene(event.sceneId);
          }
          if (event.type === 'error') {
            speech.stop();
            voiceStream = null;
            current.patchEntry(answerId, { status: 'error', text: t('avatar.errorAnswer') });
          }
          if (event.type === 'done') {
            current.patchEntry(answerId, {
              status: 'done',
              missingInfo: event.missingInfo,
              sources: event.sources,
            });
            track({
              name: 'question_answered',
              tenant: current.doc.tenant.slug,
              latencyMs: event.usage.latencyMs,
              firstTokenMs: event.usage.firstTokenMs,
              missingInfo: event.missingInfo,
              provider: event.usage.provider,
              voice: false,
            });
            if (import.meta.env.VITE_DATA_MODE !== 'supabase') {
              void import('../studio/data/repository-context')
                .then(({ createStudioRepository }) =>
                  createStudioRepository().recordUsage({
                    tenantId: current.doc.tenant.id,
                    at: new Date().toISOString(),
                    provider: event.usage.provider,
                    model: event.usage.model,
                    inputTokens: event.usage.inputTokens,
                    outputTokens: event.usage.outputTokens,
                    latencyMs: event.usage.latencyMs,
                    firstTokenMs: event.usage.firstTokenMs,
                    costUsd: event.usage.costUsd,
                    missingInfo: event.missingInfo,
                  }),
                )
                .catch(() => undefined);
            }
          }
        },
        abort.signal,
      )
        .then(async () => {
          const current = store.getState();
          const answer = current.chat.find((entry) => entry.id === answerId);
          if (
            !answer ||
            answer.status !== 'done' ||
            current.muted ||
            abort.signal.aborted ||
            !voiceStream
          ) {
            if (abortRef.current === abort) current.setVoice('idle');
            return;
          }
          await voiceStream.end();
          if (abortRef.current === abort) store.getState().setVoice('idle');
        })
        .catch((error: unknown) => {
          if (abort.signal.aborted) return;
          const current = store.getState();
          const message =
            error instanceof ApiError && error.status === 429
              ? t('avatar.rateLimited')
              : t('avatar.errorAnswer');
          current.patchEntry(answerId, { status: 'error', text: message });
          current.setVoice('idle');
        });
    },
    [store, viewer, locale, speech, t],
  );

  const stopSpeaking = useCallback(() => {
    speech.stop();
    store.getState().setVoice('idle');
  }, [speech, store]);

  return { ask, stopSpeaking, speech };
}
