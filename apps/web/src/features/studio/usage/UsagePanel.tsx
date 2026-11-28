import { Badge, Tags } from '@umbral/ui';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../../i18n/use-locale';
import { useStudioRepository } from '../data/repository-context';
import type { Membership } from '../data/studio-repository';
import type { DailyUsage } from '../data/usage';
import { summarizeUsage } from '../data/usage';

const CHART = { height: 200, top: 12, bottom: 24, left: 32, right: 8 };
const MAX_BAR_WIDTH = 22;

export function UsagePanel({ membership }: { membership: Membership }): ReactNode {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const repository = useStudioRepository();
  const tenantId = membership.tenant.id;
  const usage = useQuery({
    queryKey: ['usage', tenantId],
    queryFn: () => repository.listUsage(tenantId),
  });
  const [showTable, setShowTable] = useState(false);

  if (!usage.data) return null;
  const summary = summarizeUsage(usage.data, new Date());
  const number = new Intl.NumberFormat(locale);
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
  const money = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  });

  const tiles = [
    { label: t('studio.usage.questions'), value: number.format(summary.questions) },
    {
      label: t('studio.usage.latency'),
      value: `${number.format(summary.latencyP50)} ms`,
      detail: [`p95 ${number.format(summary.latencyP95)} ms`],
    },
    { label: t('studio.usage.firstToken'), value: `${number.format(summary.firstTokenP50)} ms` },
    { label: t('studio.usage.missing'), value: percent.format(summary.missingRate) },
    {
      label: t('studio.usage.cost'),
      value: money.format(summary.costUsd),
      detail: [
        t('studio.usage.tokensIn', { value: number.format(summary.inputTokens) }),
        t('studio.usage.tokensOut', { value: number.format(summary.outputTokens) }),
      ],
    },
  ];

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-fg-muted">{t('studio.usage.lede')}</p>
        {summary.hasSamples ? <Badge tone="warning">{t('common.demoData')}</Badge> : null}
      </div>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {tiles.map((tile) => (
          <div
            key={tile.label}
            className="rounded-[var(--radius-panel)] border border-line bg-ink-900 p-4"
          >
            <dt className="text-xs text-fg-muted">{tile.label}</dt>
            <dd className="mt-1 font-mono text-xl font-semibold tabular-nums">{tile.value}</dd>
            {tile.detail ? (
              <dd className="mt-1.5">
                <Tags variant="data" items={tile.detail} />
              </dd>
            ) : null}
          </div>
        ))}
      </dl>
      <div className="rounded-[var(--radius-panel)] border border-line bg-ink-900 p-4">
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold">{t('studio.usage.chartTitle')}</h2>
          <button
            type="button"
            className="text-xs text-fg-muted underline-offset-2 hover:text-fg hover:underline"
            onClick={() => {
              setShowTable((current) => !current);
            }}
          >
            {showTable ? t('studio.usage.showChart') : t('studio.usage.showTable')}
          </button>
        </div>
        {showTable ? (
          <DailyTable days={summary.daily} locale={locale} />
        ) : (
          <DailyChart days={summary.daily} locale={locale} />
        )}
      </div>
      <div>
        <h2 className="text-sm font-semibold">{t('studio.usage.providers')}</h2>
        <ul className="mt-2 divide-y divide-line rounded-[var(--radius-panel)] border border-line">
          {summary.providers.map((entry) => (
            <li key={entry.provider} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="flex-1 font-mono">{entry.provider}</span>
              <span className="font-mono text-fg-muted tabular-nums">
                {number.format(entry.questions)}
              </span>
              <span className="w-16 text-right font-mono text-fg-subtle tabular-nums">
                {percent.format(entry.share)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function dayLabel(day: string, locale: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
  });
}

function DailyChart({ days, locale }: { days: DailyUsage[]; locale: string }): ReactNode {
  const { t } = useTranslation();
  const [hover, setHover] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(320, Math.round(entry.contentRect.width)));
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);
  const max = Math.max(4, ...days.map((day) => day.questions));
  const step = Math.ceil(max / 4);
  const ticks = [0, step, step * 2, step * 3, step * 4];
  const top = ticks.at(-1) ?? max;
  const plotWidth = width - CHART.left - CHART.right;
  const plotHeight = CHART.height - CHART.top - CHART.bottom;
  const slot = plotWidth / days.length;
  const barWidth = Math.max(4, Math.min(MAX_BAR_WIDTH, slot * 0.55));
  const y = (value: number): number => CHART.top + plotHeight - (value / top) * plotHeight;
  const hovered = hover === null ? null : days[hover];

  return (
    <div ref={containerRef} className="relative">
      <svg
        viewBox={`0 0 ${String(width)} ${String(CHART.height)}`}
        width={width}
        height={CHART.height}
        className="block"
        role="img"
        aria-label={t('studio.usage.chartTitle')}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={CHART.left}
              x2={width - CHART.right}
              y1={y(tick)}
              y2={y(tick)}
              stroke="currentColor"
              strokeOpacity={tick === 0 ? 0.3 : 0.08}
            />
            <text
              x={CHART.left - 6}
              y={y(tick) + 3}
              textAnchor="end"
              className="fill-fg-subtle font-mono text-[10px]"
            >
              {tick}
            </text>
          </g>
        ))}
        {days.map((day, index) => {
          const x = CHART.left + index * slot + (slot - barWidth) / 2;
          const height = Math.max(0, y(0) - y(day.questions));
          return (
            <g
              key={day.day}
              onMouseEnter={() => {
                setHover(index);
              }}
              onMouseLeave={() => {
                setHover(null);
              }}
            >
              <rect
                x={CHART.left + index * slot}
                y={CHART.top}
                width={slot}
                height={plotHeight}
                fill="transparent"
              />
              <path
                d={`M ${x} ${y(0)} V ${y(0) - height + 4} Q ${x} ${y(0) - height} ${x + 4} ${y(0) - height} H ${x + barWidth - 4} Q ${x + barWidth} ${y(0) - height} ${x + barWidth} ${y(0) - height + 4} V ${y(0)} Z`}
                className="fill-accent"
                fillOpacity={hover === null || hover === index ? 1 : 0.45}
              />
              {index % 3 === 0 || index === days.length - 1 ? (
                <text
                  x={x + barWidth / 2}
                  y={CHART.height - 6}
                  textAnchor="middle"
                  className="fill-fg-subtle text-[10px]"
                >
                  {dayLabel(day.day, locale)}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      {hovered && hover !== null ? (
        <div
          className="pointer-events-none absolute top-0 rounded-md border border-line bg-ink-800 px-2.5 py-1.5 text-xs shadow-glass motion-fade"
          style={{
            left: `${String(((CHART.left + hover * slot + slot / 2) / width) * 100)}%`,
            transform: 'translateX(-50%)',
          }}
        >
          <p className="font-medium">{dayLabel(hovered.day, locale)}</p>
          <p className="text-fg-muted">
            {t('studio.usage.tooltipQuestions', { count: hovered.questions })}
          </p>
          <p className="text-fg-muted">
            {t('studio.usage.tooltipMissing', { count: hovered.missing })}
          </p>
        </div>
      ) : null}
    </div>
  );
}

function DailyTable({ days, locale }: { days: DailyUsage[]; locale: string }): ReactNode {
  const { t } = useTranslation();
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-xs text-fg-muted">
          <th className="py-1.5 font-medium">{t('studio.usage.day')}</th>
          <th className="py-1.5 text-right font-medium">{t('studio.usage.questions')}</th>
          <th className="py-1.5 text-right font-medium">{t('studio.usage.missing')}</th>
        </tr>
      </thead>
      <tbody className="font-mono tabular-nums">
        {days.map((day) => (
          <tr key={day.day} className="border-t border-line">
            <td className="py-1.5 font-sans">{dayLabel(day.day, locale)}</td>
            <td className="py-1.5 text-right">{day.questions}</td>
            <td className="py-1.5 text-right">{day.missing}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
