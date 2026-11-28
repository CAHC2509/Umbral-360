import { demoTourDocuments } from '@umbral/demo-content';
import { localize } from '@umbral/schema';
import { Tags, stagger } from '@umbral/ui';
import { Link } from '@tanstack/react-router';
import { ArrowRight, Boxes, Building2, MessagesSquare, Orbit } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { LanguageSwitch } from '../../i18n/LanguageSwitch';
import { useLocale } from '../../i18n/use-locale';

const FEATURE_ICONS = {
  viewer: Orbit,
  avatar: MessagesSquare,
  editor: Boxes,
  tenancy: Building2,
} as const;

export function HomePage(): ReactNode {
  const { t } = useTranslation();
  const { locale } = useLocale();

  return (
    <div className="min-h-dvh bg-ink-950">
      <header className="relative isolate overflow-hidden border-b border-line">
        <img
          src="/tours/casa-lumen/main-room/preview.webp"
          alt=""
          className="absolute inset-0 -z-10 size-full object-cover opacity-35"
          style={{ objectPosition: '47% 55%' }}
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-ink-950/40 via-ink-950/70 to-ink-950" />
        <nav className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <span
            className="flex items-center gap-2 font-display text-xl font-semibold tracking-tight"
            translate="no"
          >
            <img src="/favicon.svg" alt="" className="size-7" />
            Umbral
          </span>
          <div className="flex items-center gap-2">
            <Link
              to="/case-study"
              className="rounded-md px-3 py-2 text-sm text-fg-muted transition-colors hover:text-fg"
            >
              {t('home.caseStudy')}
            </Link>
            <LanguageSwitch />
          </div>
        </nav>
        <div className="mx-auto max-w-6xl px-5 pt-14 pb-20 sm:pt-24 sm:pb-28">
          <h1
            className="max-w-3xl text-4xl leading-[1.05] font-semibold tracking-tight text-balance motion-rise sm:text-6xl"
            style={stagger(1)}
          >
            {t('home.title')}
          </h1>
          <p
            className="mt-5 max-w-2xl text-base leading-relaxed text-fg-muted motion-rise sm:text-lg"
            style={stagger(2)}
          >
            {t('home.lede')}
          </p>
          <div className="mt-8 flex flex-wrap gap-3 motion-rise" style={stagger(3)}>
            <Link
              to="/t/$tenant/$tour"
              params={{ tenant: 'casa-lumen', tour: 'showroom' }}
              className="inline-flex h-12 items-center gap-2 rounded-[var(--radius-control)] bg-accent px-5 font-medium text-on-accent motion-press hover:bg-accent-hover"
            >
              {t('home.tryTour')}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
            <Link
              to="/studio"
              className="inline-flex h-12 items-center rounded-[var(--radius-control)] border border-line-strong bg-white/5 px-5 font-medium motion-press hover:bg-white/10"
            >
              {t('home.openStudio')}
            </Link>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-5 py-16" aria-labelledby="tours-title">
        <h2 id="tours-title" className="text-2xl font-semibold tracking-tight">
          {t('home.toursTitle')}
        </h2>
        <p className="mt-2 max-w-2xl text-fg-muted">{t('home.toursLede')}</p>
        <ul className="mt-8 grid gap-5 md:grid-cols-2">
          {demoTourDocuments.map((doc) => {
            const firstScene = doc.tour.scenes[0];
            return (
              <li key={doc.tour.id} className="motion-reveal">
                <Link
                  to="/t/$tenant/$tour"
                  params={{ tenant: doc.tenant.slug, tour: doc.tour.slug }}
                  className="brand-scope group block overflow-hidden rounded-[var(--radius-panel)] border border-line bg-ink-900 motion-lift hover:border-line-strong"
                  style={{ '--brand-accent': doc.tenant.brand.accent } as CSSProperties}
                >
                  <div className="relative aspect-[2/1] overflow-hidden">
                    {firstScene?.panorama.type === 'tiles' ? (
                      <img
                        src={firstScene.panorama.previewUrl.replace('preview.webp', 'thumb.webp')}
                        alt=""
                        loading="lazy"
                        className="size-full object-cover motion-zoom"
                      />
                    ) : null}
                    <span
                      className="absolute top-3 left-3 rounded-full px-2.5 py-1 text-xs font-medium text-white"
                      style={{ background: doc.tenant.brand.accent }}
                    >
                      {doc.tenant.brand.wordmark}
                    </span>
                  </div>
                  <div className="p-5">
                    <h3 className="text-lg font-semibold">{localize(doc.tour.title, locale)}</h3>
                    <p className="mt-1 text-sm text-fg-muted">
                      {localize(doc.tour.description, locale)}
                    </p>
                    <Tags
                      variant="data"
                      items={[
                        t('home.scenes', { count: doc.tour.scenes.length }),
                        t('home.products', { count: doc.products.length }),
                      ]}
                      className="mt-3"
                    />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="border-t border-line bg-ink-900/60" aria-labelledby="features-title">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <h2 id="features-title" className="text-2xl font-semibold tracking-tight">
            {t('home.featuresTitle')}
          </h2>
          <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {(Object.keys(FEATURE_ICONS) as (keyof typeof FEATURE_ICONS)[]).map((key) => {
              const Icon = FEATURE_ICONS[key];
              return (
                <li key={key} className="motion-reveal">
                  <Icon className="size-6 text-accent" aria-hidden />
                  <h3 className="mt-3 font-semibold">{t(`home.features.${key}.title`)}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-fg-muted">
                    {t(`home.features.${key}.body`)}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-xs text-fg-subtle">
          <span>{t('home.footer')}</span>
          <Link to="/credits" className="hover:text-fg">
            {t('common.credits')}
          </Link>
        </div>
      </footer>
    </div>
  );
}
