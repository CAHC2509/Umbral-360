import type { Locale } from '@umbral/schema';
import { Tooltip, cn } from '@umbral/ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from './use-locale';

const LOCALES: readonly Locale[] = ['es', 'en'];
const US_STRIPES = 7;

export function Flag({ locale, className }: { locale: Locale; className?: string }): ReactNode {
  return (
    <svg
      viewBox="0 0 30 20"
      aria-hidden
      className={cn('h-3 w-[18px] shrink-0 rounded-[2.5px] ring-1 ring-white/25', className)}
    >
      {locale === 'es' ? (
        <>
          <rect width="30" height="20" fill="#AA151B" />
          <rect y="5" width="30" height="10" fill="#F1BF00" />
        </>
      ) : (
        <>
          {Array.from({ length: US_STRIPES }, (_, index) => (
            <rect
              key={index}
              y={(index * 20) / US_STRIPES}
              width="30"
              height={20 / US_STRIPES + 0.05}
              fill={index % 2 === 0 ? '#B22234' : '#FFFFFF'}
            />
          ))}
          <rect width="13" height={(20 / US_STRIPES) * 4} fill="#3C3B6E" />
        </>
      )}
    </svg>
  );
}

export function LanguageSwitch({ className }: { className?: string }): ReactNode {
  const { t } = useTranslation();
  const { locale, setLocale } = useLocale();

  return (
    <div
      role="group"
      aria-label={t('common.language')}
      className={cn(
        'inline-flex shrink-0 items-center rounded-[var(--radius-control)] border border-line bg-white/6 p-0.5',
        className,
      )}
    >
      {LOCALES.map((option) => {
        const active = option === locale;
        return (
          <Tooltip
            key={option}
            content={t(`common.languages.${option}`)}
            detail={active ? undefined : t('common.languageHint')}
          >
            <button
              type="button"
              lang={option}
              aria-pressed={active}
              aria-label={t(`common.languages.${option}`)}
              onClick={() => {
                if (!active) setLocale(option);
              }}
              className={cn(
                'inline-flex h-7 items-center gap-1.5 rounded-[calc(var(--radius-control)-3px)] px-1 font-mono min-[380px]:px-1.5 sm:px-2 text-[11.5px] font-medium tracking-wide motion-press',
                active
                  ? 'bg-white/16 text-fg shadow-[inset_0_0_0_1px_rgb(255_255_255/0.14)]'
                  : 'text-fg-muted hover:bg-white/8 hover:text-fg',
              )}
            >
              <Flag locale={option} className={active ? '' : 'opacity-70'} />
              <span aria-hidden className="hidden sm:inline">
                {option.toUpperCase()}
              </span>
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}
