import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

type Credit = { name: string; source: string; license: string; url: string };

const CREDITS: Credit[] = [
  {
    name: 'Decor Shop, Wooden Lounge, Sculpture Exhibition, Museum of Ethnography',
    source: 'Poly Haven',
    license: 'CC0',
    url: 'https://polyhaven.com/hdris',
  },
  {
    name: 'Fraunces',
    source: 'Undercase Type',
    license: 'OFL-1.1',
    url: 'https://github.com/undercasetype/Fraunces',
  },
  {
    name: 'Manrope',
    source: 'Mikhail Sharanda',
    license: 'OFL-1.1',
    url: 'https://github.com/sharanda/manrope',
  },
  {
    name: 'IBM Plex Mono',
    source: 'IBM',
    license: 'OFL-1.1',
    url: 'https://github.com/IBM/plex',
  },
  {
    name: 'Lucide icons',
    source: 'Lucide contributors',
    license: 'ISC',
    url: 'https://lucide.dev',
  },
  {
    name: 'three.js, @pixiv/three-vrm',
    source: 'three.js authors, pixiv',
    license: 'MIT',
    url: 'https://threejs.org',
  },
  { name: 'Radix UI', source: 'WorkOS', license: 'MIT', url: 'https://www.radix-ui.com' },
];

export function CreditsPage(): ReactNode {
  const { t } = useTranslation();
  return (
    <main className="mx-auto min-h-dvh max-w-3xl px-5 py-12">
      <Link to="/" className="text-sm text-fg-muted hover:text-fg">
        ← {t('common.back')}
      </Link>
      <h1 className="mt-6 text-3xl font-semibold tracking-tight">{t('credits.title')}</h1>
      <p className="mt-2 text-fg-muted">{t('credits.lede')}</p>
      <ul className="mt-8 divide-y divide-line rounded-[var(--radius-panel)] border border-line">
        {CREDITS.map((credit) => (
          <li key={credit.name} className="flex flex-wrap items-baseline justify-between gap-2 p-4">
            <span>
              <a
                href={credit.url}
                target="_blank"
                rel="noreferrer"
                className="font-medium hover:text-accent"
              >
                {credit.name}
              </a>
              <span className="block text-sm text-fg-muted">{credit.source}</span>
            </span>
            <span className="font-mono text-xs text-fg-subtle">{credit.license}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}
