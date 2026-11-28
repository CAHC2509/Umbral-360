import { Link } from '@tanstack/react-router';
import { Boxes, MessagesSquare, Mic, ShieldCheck } from 'lucide-react';
import { Tags } from '@umbral/ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

const CHALLENGES = [
  { key: 'tiles', icon: Boxes },
  { key: 'grounding', icon: MessagesSquare },
  { key: 'tenancy', icon: ShieldCheck },
  { key: 'voice', icon: Mic },
] as const;

const QUALITY = [
  { key: 'unit', value: '206' },
  { key: 'rls', value: '18' },
  { key: 'evals', value: '19/19' },
  { key: 'e2e', value: '13' },
] as const;

const STACK = [
  'TypeScript',
  'React 19',
  'Vite',
  'TanStack Router',
  'TanStack Query',
  'Tailwind v4',
  'Radix',
  'three.js',
  'WebGL2',
  'WebXR',
  'React Flow',
  'Hono',
  'Cloudflare Workers',
  'Workers AI',
  'AI Gateway',
  'Supabase',
  'Postgres',
  'RLS',
  'pgvector',
  'Groq',
  'Zod',
  'Vitest',
  'Playwright',
  'PGlite',
  'GitHub Actions',
  'Sentry',
  'PostHog',
  'Langfuse',
];

export function CaseStudyPage(): ReactNode {
  const { t } = useTranslation();
  return (
    <main className="mx-auto min-h-dvh max-w-4xl px-5 py-12">
      <Link to="/" className="text-sm text-fg-muted hover:text-fg">
        ← {t('common.back')}
      </Link>
      <h1 className="mt-6 text-4xl font-semibold tracking-tight text-balance">
        {t('caseStudy.title')}
      </h1>
      <p className="mt-3 max-w-2xl text-lg leading-relaxed text-fg-muted">{t('caseStudy.lede')}</p>

      <section className="mt-12" aria-labelledby="challenges">
        <h2 id="challenges" className="text-xl font-semibold">
          {t('caseStudy.challengesTitle')}
        </h2>
        <ul className="mt-5 grid gap-5 sm:grid-cols-2">
          {CHALLENGES.map(({ key, icon: Icon }) => (
            <li
              key={key}
              className="rounded-[var(--radius-panel)] border border-line bg-ink-900 p-5"
            >
              <Icon className="size-5 text-accent" aria-hidden />
              <h3 className="mt-3 font-semibold">{t(`caseStudy.challenges.${key}.title`)}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">
                {t(`caseStudy.challenges.${key}.body`)}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-12" aria-labelledby="quality">
        <h2 id="quality" className="text-xl font-semibold">
          {t('caseStudy.qualityTitle')}
        </h2>
        <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {QUALITY.map(({ key, value }) => (
            <div key={key} className="rounded-[var(--radius-panel)] border border-line p-4">
              <dt className="text-xs text-fg-muted">{t(`caseStudy.quality.${key}`)}</dt>
              <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mt-12" aria-labelledby="stack">
        <h2 id="stack" className="text-xl font-semibold">
          {t('caseStudy.stackTitle')}
        </h2>
        <Tags items={STACK} className="mt-4 gap-2" />
      </section>

      <div className="mt-12 flex flex-wrap gap-3">
        <Link
          to="/t/$tenant/$tour"
          params={{ tenant: 'casa-lumen', tour: 'showroom' }}
          className="inline-flex h-11 items-center rounded-[var(--radius-control)] bg-accent px-5 font-medium text-on-accent hover:bg-accent-hover"
        >
          {t('caseStudy.ctaTour')}
        </Link>
        <Link
          to="/studio"
          className="inline-flex h-11 items-center rounded-[var(--radius-control)] border border-line-strong px-5 font-medium hover:bg-white/8"
        >
          {t('caseStudy.ctaStudio')}
        </Link>
      </div>
    </main>
  );
}
