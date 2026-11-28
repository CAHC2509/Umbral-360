import { localize } from '@umbral/schema';
import { Button, Glass, Presence } from '@umbral/ui';
import { GitCompareArrows, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../i18n/use-locale';
import { MAX_SELECTED, useTourStore } from './tour-store';

export function SelectionTray({ onCompare }: { onCompare: () => void }): ReactNode {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const selected = useTourStore((state) => state.selected);
  const products = useTourStore((state) => state.doc.products);
  const toggleSelected = useTourStore((state) => state.toggleSelected);
  const clearSelection = useTourStore((state) => state.clearSelection);
  const avatarChosen = useTourStore((state) => state.avatarId !== null);

  return (
    <Presence present={selected.length > 0}>
      {selected.length > 0 ? (
        <Glass
          strong
          className="pointer-events-auto flex max-w-[92vw] flex-wrap items-center gap-2 p-2 pl-3 motion-rise"
          aria-live="polite"
        >
          <span className="text-xs font-medium text-fg-muted">
            {t('tour.selectedCount', { count: selected.length })}
          </span>
          {selected.map((id) => {
            const product = products.find((candidate) => candidate.id === id);
            if (!product) return null;
            const name = localize(product.name, locale);
            return (
              <span
                key={id}
                className="inline-flex items-center gap-1 rounded-full border border-accent/50 bg-accent-soft py-0.5 pr-1 pl-2.5 text-xs font-medium motion-pop"
              >
                {name}
                <button
                  type="button"
                  aria-label={`${t('tour.removeSelection')}: ${name}`}
                  className="grid size-5 place-items-center rounded-full text-fg-muted hover:bg-white/15 hover:text-fg"
                  onClick={() => {
                    toggleSelected(id);
                  }}
                >
                  <X className="size-3" aria-hidden />
                </button>
              </span>
            );
          })}
          {selected.length === MAX_SELECTED && avatarChosen ? (
            <Button
              size="sm"
              variant="primary"
              icon={<GitCompareArrows />}
              onClick={onCompare}
              className="motion-pop"
            >
              {t('tour.compareThese')}
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" onClick={clearSelection}>
            {t('tour.clearSelection')}
          </Button>
        </Glass>
      ) : null}
    </Presence>
  );
}
