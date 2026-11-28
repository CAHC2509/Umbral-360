import type { Avatar } from '@umbral/schema';
import { localize } from '@umbral/schema';
import type { MotionProps } from '@umbral/ui';
import { Glass, Tags, stagger } from '@umbral/ui';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../i18n/use-locale';
import { useTourStore } from '../tour/tour-store';
import { AvatarFigure } from './AvatarFigure';

export function AvatarPicker({
  onChosen,
  ...motion
}: MotionProps & { onChosen: (avatarId: string) => void }): ReactNode {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const doc = useTourStore((state) => state.doc);

  return (
    <div
      {...motion}
      className="pointer-events-auto absolute inset-0 z-20 grid place-items-center overflow-y-auto bg-ink-950/45 p-4 backdrop-blur-[2px] motion-fade"
    >
      <Glass
        strong
        className="w-[min(96vw,880px)] p-5 motion-sheet sm:p-7"
        role="dialog"
        aria-modal="true"
        aria-labelledby="avatar-picker-title"
      >
        <Tags variant="eyebrow" items={[doc.tenant.name, localize(doc.tour.title, locale)]} />
        <h1
          id="avatar-picker-title"
          className="mt-2 text-2xl font-semibold tracking-tight text-balance sm:text-3xl"
        >
          {t('avatar.chooseTitle')}
        </h1>
        <p className="mt-1.5 text-sm text-fg-muted">{t('avatar.chooseLede')}</p>
        <ul className="mt-6 grid gap-3 sm:grid-cols-3">
          {doc.avatars.map((avatar, index) => (
            <li key={avatar.id} className="motion-rise" style={stagger(index + 2)}>
              <GuideCard
                avatar={avatar}
                onChoose={() => {
                  onChosen(avatar.id);
                }}
              />
            </li>
          ))}
        </ul>
      </Glass>
    </div>
  );
}

function GuideCard({ avatar, onChoose }: { avatar: Avatar; onChoose: () => void }): ReactNode {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const [cue, setCue] = useState(0);
  const greet = (): void => {
    setCue((count) => count + 1);
  };

  return (
    <button
      type="button"
      aria-label={t('avatar.choose', { name: avatar.name })}
      onClick={onChoose}
      onPointerEnter={greet}
      onFocus={greet}
      className="flex h-full w-full items-center gap-4 rounded-[var(--radius-panel)] border border-line bg-white/4 p-3 text-left motion-lift hover:border-accent hover:bg-accent-soft focus-visible:border-accent sm:flex-col sm:items-stretch sm:gap-3 sm:p-3 sm:text-center"
    >
      <AvatarFigure
        avatar={avatar}
        framing="bust"
        cue={cue}
        className="size-20 shrink-0 sm:aspect-square sm:size-auto sm:w-full sm:rounded-[calc(var(--radius-panel)-4px)]"
      />
      <span className="min-w-0 sm:px-1 sm:pb-1">
        <span className="block text-base font-semibold">{avatar.name}</span>
        <span
          className="block text-xs font-medium"
          style={{ color: `color-mix(in oklab, ${avatar.color} 62%, white)` }}
        >
          {localize(avatar.role, locale)}
        </span>
        <span className="mt-1.5 block text-[13px] leading-relaxed text-fg-muted">
          {localize(avatar.persona, locale)}
        </span>
      </span>
    </button>
  );
}
