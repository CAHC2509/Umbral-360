import { localize } from '@umbral/schema';
import { Badge, Glass, IconButton, Presence, cn, motionOrigin, stagger } from '@umbral/ui';
import { ChevronDown, Mic, MicOff, Repeat2, Send, Square } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../i18n/use-locale';
import type { ChatEntry } from '../tour/tour-store';
import { useTourStore } from '../tour/tour-store';
import { AvatarFigure } from './AvatarFigure';
import type { SpeechOutput } from './speech-output';
import type { SpeechInputError } from './use-speech-input';
import { useSpeechInput } from './use-speech-input';

const SPEECH_ERROR_KEYS: Record<NonNullable<SpeechInputError>, string> = {
  denied: 'avatar.micDenied',
  unavailable: 'avatar.voiceUnavailable',
  'no-speech': 'avatar.noSpeech',
};

export type AvatarDockProps = {
  ask: (question: string) => void;
  stopSpeaking: () => void;
  speech: SpeechOutput;
  onChangeAvatar: () => void;
};

export function AvatarDock({
  ask,
  stopSpeaking,
  speech,
  onChangeAvatar,
}: AvatarDockProps): ReactNode {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const doc = useTourStore((state) => state.doc);
  const avatarId = useTourStore((state) => state.avatarId);
  const chat = useTourStore((state) => state.chat);
  const voice = useTourStore((state) => state.voice);
  const selected = useTourStore((state) => state.selected);
  const dockOpen = useTourStore((state) => state.dockOpen);
  const setDockOpen = useTourStore((state) => state.setDockOpen);
  const [draft, setDraft] = useState('');
  const [bubbleCue, setBubbleCue] = useState(0);
  const listRef = useRef<HTMLOListElement>(null);
  const input = useSpeechInput(locale, ask);

  const avatar = doc.avatars.find((candidate) => candidate.id === avatarId);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [chat]);

  if (!avatar) return null;

  const mood =
    input.state === 'listening'
      ? 'listening'
      : voice === 'thinking'
        ? 'thinking'
        : voice === 'speaking'
          ? 'speaking'
          : 'idle';
  const status =
    input.state === 'listening'
      ? t('avatar.listening')
      : voice === 'thinking' || input.state === 'transcribing'
        ? t('avatar.thinking')
        : voice === 'speaking'
          ? t('avatar.speaking')
          : localize(avatar.role, locale);

  const suggestions =
    selected.length === 2
      ? [t('avatar.suggestions.compare'), t('avatar.suggestions.delivery')]
      : selected.length === 1
        ? [t('avatar.suggestions.price')]
        : [t('avatar.suggestions.scene')];

  const submit = (event: { preventDefault: () => void }): void => {
    event.preventDefault();
    if (!draft.trim()) return;
    ask(draft);
    setDraft('');
  };

  const bubble = (
    <button
      type="button"
      onClick={() => {
        setDockOpen(true);
      }}
      aria-label={t('avatar.expand')}
      onPointerEnter={() => {
        setBubbleCue((count) => count + 1);
      }}
      style={motionOrigin('100% 100%')}
      className={cn(
        'pointer-events-auto rounded-full border-2 shadow-pop motion-pop motion-lift',
        voice === 'speaking' ? 'border-accent' : 'border-line-strong',
      )}
    >
      <AvatarFigure
        avatar={avatar}
        mood={mood}
        voice={voice === 'speaking' ? speech : null}
        cue={bubbleCue}
        className="size-20"
      />
    </button>
  );

  const greeting: ChatEntry = {
    id: 'greeting',
    role: 'assistant',
    text: localize(avatar.greeting, locale),
    status: 'done',
  };

  const panel = (
    <Glass
      className="pointer-events-auto flex max-h-[min(70vh,560px)] w-full flex-col motion-pop sm:w-[360px]"
      style={motionOrigin('100% 100%')}
      role="complementary"
      aria-label={avatar.name}
    >
      <header className="flex items-center gap-3 border-b border-line p-3">
        <AvatarFigure
          avatar={avatar}
          mood={mood}
          voice={voice === 'speaking' ? speech : null}
          cue={1}
          className="size-18 shrink-0"
        />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold">{avatar.name}</p>
          <p className="flex items-center gap-1.5 text-xs text-fg-muted" aria-live="polite">
            {voice === 'speaking' ? (
              <span aria-hidden className="flex h-3 items-end gap-[2px]">
                {[0, 1, 2, 3].map((bar) => (
                  <span
                    key={bar}
                    className="w-[2.5px] rounded-full bg-accent motion-equalizer"
                    style={stagger(bar, { height: `${6 + ((bar * 5) % 7)}px` })}
                  />
                ))}
              </span>
            ) : null}
            {status}
          </p>
        </div>
        <IconButton label={t('avatar.change')} size="sm" onClick={onChangeAvatar}>
          <Repeat2 />
        </IconButton>
        <IconButton
          label={t('avatar.minimize')}
          size="sm"
          onClick={() => {
            setDockOpen(false);
          }}
        >
          <ChevronDown />
        </IconButton>
      </header>

      <ol
        ref={listRef}
        className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3"
        aria-live="polite"
        aria-relevant="additions text"
      >
        {[greeting, ...chat].map((entry) => (
          <ChatBubble key={entry.id} entry={entry} />
        ))}
        {input.state === 'listening' && input.interim ? (
          <li className="self-end rounded-xl rounded-br-sm bg-accent/50 px-3 py-2 text-[13px] italic">
            {input.interim}
          </li>
        ) : null}
      </ol>

      <div className="flex flex-wrap gap-1.5 px-3 pb-2">
        {suggestions.map((suggestion, index) => (
          <button
            key={suggestion}
            type="button"
            onClick={() => {
              ask(suggestion);
            }}
            style={stagger(index)}
            className="rounded-full border border-line bg-white/5 px-2.5 py-1 text-[12px] text-fg-muted motion-pop motion-press hover:border-accent hover:text-fg"
          >
            {suggestion}
          </button>
        ))}
      </div>

      {input.error ? (
        <p className="px-3 pb-2 text-xs text-warning motion-rise" role="status">
          {t(SPEECH_ERROR_KEYS[input.error])}
        </p>
      ) : null}

      <form onSubmit={submit} className="flex items-center gap-2 border-t border-line p-2.5">
        <IconButton
          label={input.state === 'listening' ? t('avatar.stopListening') : t('avatar.speak')}
          active={input.state === 'listening'}
          onClick={() => {
            if (input.state === 'listening') input.stop();
            else {
              stopSpeaking();
              input.start();
            }
          }}
        >
          {input.state === 'listening' ? <MicOff /> : <Mic />}
        </IconButton>
        <label htmlFor="avatar-question" className="sr-only">
          {t('avatar.placeholder')}
        </label>
        <input
          id="avatar-question"
          value={draft}
          maxLength={600}
          autoComplete="off"
          onChange={(event) => {
            setDraft(event.target.value);
          }}
          placeholder={t('avatar.placeholder')}
          className="h-10 min-w-0 flex-1 rounded-[var(--radius-control)] border border-line bg-ink-850/80 px-3 text-sm transition-colors placeholder:text-fg-subtle focus:border-accent focus:outline-none"
        />
        {voice === 'speaking' && !draft.trim() ? (
          <IconButton label={t('avatar.stopSpeaking')} onClick={stopSpeaking}>
            <Square />
          </IconButton>
        ) : (
          <IconButton
            label={t('avatar.send')}
            type="submit"
            disabled={!draft.trim()}
            active={draft.trim().length > 0}
          >
            <Send />
          </IconButton>
        )}
      </form>
    </Glass>
  );

  return (
    <div className="grid w-full items-end justify-items-end sm:w-auto [&>*]:[grid-area:1/1]">
      <Presence present={!dockOpen}>{bubble}</Presence>
      <Presence present={dockOpen}>{panel}</Presence>
    </div>
  );
}

function ChatBubble({ entry }: { entry: ChatEntry }): ReactNode {
  const { t } = useTranslation();
  const isUser = entry.role === 'user';
  return (
    <li
      className={cn(
        'max-w-[88%] rounded-xl px-3 py-2 text-[13.5px] leading-relaxed motion-rise',
        isUser
          ? 'self-end rounded-br-sm bg-accent text-on-accent'
          : 'self-start rounded-bl-sm border border-line bg-white/6',
        entry.status === 'error' && 'border-danger/50 text-danger',
      )}
    >
      {entry.text ||
        (entry.status === 'streaming' ? (
          <span className="text-fg-muted">{t('avatar.thinking')}</span>
        ) : null)}
      {entry.status === 'done' && !isUser && entry.missingInfo ? (
        <Badge tone="warning" className="mt-2 block w-fit motion-pop">
          {t('avatar.missingInfo')}
        </Badge>
      ) : null}
    </li>
  );
}
