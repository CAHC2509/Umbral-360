import { formatPrice } from '@umbral/ai';
import type { Hotspot, Product } from '@umbral/schema';
import { localize } from '@umbral/schema';
import type { MotionProps } from '@umbral/ui';
import { Badge, Button, Dialog, Glass, IconButton, Presence } from '@umbral/ui';
import { Check, MessageCircle, Plus, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../i18n/use-locale';
import { useTourStore } from './tour-store';

const HIGHLIGHT_SPECS = 3;

export function FocusPanel({ onAsk }: { onAsk: (question: string) => void }): ReactNode {
  const sceneId = useTourStore((state) => state.navigation.sceneId);
  const focusedId = useTourStore((state) => state.focusedHotspotId);
  const doc = useTourStore((state) => state.doc);
  const scene = doc.tour.scenes.find((candidate) => candidate.id === sceneId);
  const hotspot = scene?.hotspots.find((candidate) => candidate.id === focusedId);
  const card = hotspot && hotspot.type !== 'video';
  return (
    <>
      <Presence present={Boolean(card)}>
        {hotspot && card ? <FocusCard key={hotspot.id} hotspot={hotspot} onAsk={onAsk} /> : null}
      </Presence>
      {hotspot?.type === 'video' ? <VideoDialog hotspot={hotspot} /> : null}
    </>
  );
}

function FocusCard({
  hotspot,
  onAsk,
  ...motion
}: MotionProps & {
  hotspot: Hotspot;
  onAsk: (question: string) => void;
}): ReactNode {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const doc = useTourStore((state) => state.doc);
  const focusHotspot = useTourStore((state) => state.focusHotspot);
  const selected = useTourStore((state) => state.selected);
  const toggleSelected = useTourStore((state) => state.toggleSelected);
  const avatarId = useTourStore((state) => state.avatarId);

  const close = (): void => {
    focusHotspot(null);
  };

  const avatar = doc.avatars.find((candidate) => candidate.id === avatarId);
  const product: Product | undefined =
    hotspot.type === 'product'
      ? doc.products.find((candidate) => candidate.id === hotspot.productId)
      : undefined;

  return (
    <Glass
      strong
      {...motion}
      className="pointer-events-auto w-[min(92vw,340px)] p-4 motion-rise"
      role="region"
      aria-label={localize(hotspot.label, locale)}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[15px] leading-snug font-semibold text-balance">
            {product ? localize(product.name, locale) : localize(hotspot.label, locale)}
          </h2>
          {product ? (
            <p className="mt-0.5 font-mono text-[13px] text-fg-muted">
              {formatPrice(product, locale) ?? t('tour.priceOnRequest')}
            </p>
          ) : null}
        </div>
        <IconButton label={t('common.close')} size="sm" onClick={close}>
          <X />
        </IconButton>
      </div>

      {product ? (
        <>
          <p className="mt-2 text-[13px] leading-relaxed text-fg-muted">
            {localize(product.summary, locale)}
          </p>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[12.5px]">
            {product.specs.slice(0, HIGHLIGHT_SPECS).map((spec) => (
              <div key={spec.key} className="contents">
                <dt className="text-fg-subtle">{localize(spec.label, locale)}</dt>
                <dd className="text-fg">
                  {typeof spec.value === 'object' ? localize(spec.value, locale) : spec.value}
                  {spec.unit ? ` ${spec.unit}` : ''}
                </dd>
              </div>
            ))}
          </dl>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={selected.includes(product.id) ? 'primary' : 'secondary'}
              icon={selected.includes(product.id) ? <Check /> : <Plus />}
              aria-pressed={selected.includes(product.id)}
              onClick={() => {
                toggleSelected(product.id);
              }}
            >
              {selected.includes(product.id) ? t('tour.selected') : t('tour.selectToCompare')}
            </Button>
            {avatar ? (
              <Button
                size="sm"
                variant="ghost"
                icon={<MessageCircle />}
                onClick={() => {
                  onAsk(
                    locale === 'es'
                      ? `Cuéntame sobre ${localize(product.name, locale)}`
                      : `Tell me about ${localize(product.name, locale)}`,
                  );
                }}
              >
                {t('tour.askAbout', { name: avatar.name })}
              </Button>
            ) : null}
          </div>
        </>
      ) : hotspot.type === 'info' ? (
        <p className="mt-2 text-[13px] leading-relaxed text-fg-muted">
          {localize(hotspot.body, locale)}
        </p>
      ) : null}
      <Badge className="mt-3">{t('common.demoData')}</Badge>
    </Glass>
  );
}

function VideoDialog({ hotspot }: { hotspot: Extract<Hotspot, { type: 'video' }> }): ReactNode {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const focusHotspot = useTourStore((state) => state.focusHotspot);
  const [failed, setFailed] = useState(false);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) focusHotspot(null);
      }}
      title={localize(hotspot.label, locale)}
      closeLabel={t('common.close')}
      className="w-[min(94vw,760px)]"
    >
      {failed ? (
        <p className="rounded-[var(--radius-control)] border border-line bg-white/5 p-6 text-center text-sm text-fg-muted">
          {t('tour.videoUnavailable')}
        </p>
      ) : (
        <video
          src={hotspot.videoUrl}
          poster={hotspot.posterUrl}
          controls
          autoPlay
          playsInline
          className="aspect-video w-full rounded-[var(--radius-control)] bg-black"
          onError={() => {
            setFailed(true);
          }}
        />
      )}
    </Dialog>
  );
}
