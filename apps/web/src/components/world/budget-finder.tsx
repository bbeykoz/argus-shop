'use client';

import type { BudgetMode, BudgetScale } from '@argus/config';
import { formatNumber, formatPrice } from '@argus/i18n/client';
import type { Currency, Locale } from '@argus/types';
import { cn } from '@argus/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import type { BudgetAnswer, BudgetGroup } from '../../lib/budget';
import { tintStyle } from './category-icon';
import { Glyph } from './glyph';

const MODES: readonly BudgetMode[] = ['buy', 'rent'];

/** Kaydırma durunca istek gider. */
const SETTLE_MS = 160;

/**
 * "Bütçene göre bul" (göze çarpanlar 6): tutar kaydırılınca o paraya kaç araç ve ev olduğu, en
 * yakın ilanların fotoğrafıyla görünür. İlk sonuç sunucuda çizilir; bağlantılar süzülmüş listeyi
 * açar.
 */
export function BudgetFinder({
  scales,
  currency,
  initial,
}: {
  readonly scales: Readonly<Record<BudgetMode, BudgetScale>>;
  readonly currency: Currency;
  /** Satın alma ölçeğinin açılış durağındaki sonuç. */
  readonly initial: BudgetAnswer;
}) {
  const t = useTranslations('web.budget');
  const locale = useLocale() as Locale;
  const id = useId();
  const [mode, setMode] = useState<BudgetMode>('buy');
  const [steps, setSteps] = useState({ buy: scales.buy.start, rent: scales.rent.start });
  const [failed, setFailed] = useState(false);
  const step = steps[mode];
  const key = `${mode}-${step}`;
  const [answers, setAnswers] = useState<Readonly<Record<string, BudgetAnswer>>>({
    [`buy-${scales.buy.start}`]: initial,
  });
  // Yeni sonuç gelene kadar aynı ölçeğin son sonucu durur; ekran boşalmaz.
  const [last, setLast] = useState<Partial<Record<BudgetMode, string>>>({
    buy: `buy-${scales.buy.start}`,
  });
  const known = useRef(new Set([`buy-${scales.buy.start}`]));

  useEffect(() => {
    if (known.current.has(key)) return;
    const request = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/budget?mode=${mode}&step=${step}&locale=${locale}`, { signal: request.signal })
        .then((response) =>
          response.ok
            ? (response.json() as Promise<BudgetAnswer>)
            : Promise.reject(new Error(String(response.status))),
        )
        .then((answer) => {
          known.current.add(key);
          setAnswers((all) => ({ ...all, [key]: answer }));
          setLast((all) => ({ ...all, [mode]: key }));
          setFailed(false);
        })
        .catch(() => {
          if (!request.signal.aborted) setFailed(true);
        });
    }, SETTLE_MS);
    return () => {
      clearTimeout(timer);
      request.abort();
    };
  }, [key, mode, step, locale]);

  const { steps: amounts } = scales[mode];
  const amount = formatPrice({ amountMinor: amounts[step]! * 100, currency }, locale);
  const text = mode === 'rent' ? t('monthly', { amount }) : amount;
  const shown = answers[key] ?? answers[last[mode] ?? ''];
  const fresh = answers[key] !== undefined;
  const move = (value: number) => setSteps((all) => ({ ...all, [mode]: value }));

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="budget-finder flex flex-col gap-5 rounded-3xl border border-border p-5 sm:p-7"
      data-testid="budget-finder"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 id={`${id}-title`} className="text-2xl font-extrabold tracking-tight sm:text-3xl">
            {t('title')}
          </h2>
          <p className="text-sm text-muted-foreground sm:text-base">{t('subtitle')}</p>
        </div>
        <div role="group" aria-label={t('modes')} className="budget-modes">
          {MODES.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => {
                setFailed(false);
                setMode(value);
              }}
              data-testid={`budget-mode-${value}`}
            >
              {t(`mode.${value}`)}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-range`} className="text-sm font-semibold text-muted-foreground">
          {t(`label.${mode}`)}
        </label>
        <output
          htmlFor={`${id}-range`}
          className="whitespace-nowrap text-4xl font-black tabular-nums tracking-tight sm:text-5xl"
          data-testid="budget-amount"
        >
          {text}
        </output>
        <input
          id={`${id}-range`}
          type="range"
          min={0}
          max={amounts.length - 1}
          step={1}
          value={step}
          onChange={(event) => move(Number(event.target.value))}
          aria-valuetext={text}
          className="budget-range"
          style={{ '--fill': `${(step / (amounts.length - 1)) * 100}%` } as CSSProperties}
          data-testid="budget-range"
        />
      </div>

      <div
        aria-live="polite"
        aria-busy={!fresh && !failed}
        className={cn(
          'grid gap-4 transition-opacity motion-reduce:transition-none',
          mode === 'buy' && 'lg:grid-cols-2',
          !fresh && 'opacity-60',
        )}
        data-testid="budget-groups"
      >
        {failed && !fresh ? (
          <p role="status" className="text-sm text-muted-foreground lg:col-span-full">
            {t('failed')}
          </p>
        ) : null}
        {shown?.groups.map((group) => (
          <Group key={group.key} group={group} locale={locale} t={t} />
        ))}
      </div>
    </section>
  );
}

function Group({
  group,
  locale,
  t,
}: {
  readonly group: BudgetGroup;
  readonly locale: Locale;
  readonly t: ReturnType<typeof useTranslations<'web.budget'>>;
}) {
  const count = `${formatNumber(group.count, locale)}${group.more ? '+' : ''}`;
  return (
    <article
      style={tintStyle(group.tint)}
      className="budget-group flex flex-col gap-3 rounded-2xl p-4"
      data-testid={`budget-group-${group.key}`}
    >
      <a
        href={group.href}
        className="group flex items-center gap-3 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
      >
        <span className="category-face relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl text-white">
          <Glyph name={group.icon} className="relative size-7" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="text-2xl font-black tabular-nums" data-testid="budget-count">
            {count}
          </span>
          <span className="truncate text-sm font-semibold text-muted-foreground">{group.name}</span>
        </span>
        {group.count > 0 ? (
          <span className="shrink-0 text-sm font-bold text-primary group-hover:underline">
            {t('see')}
          </span>
        ) : null}
      </a>
      {group.listings.length > 0 ? (
        <ul className="grid grid-cols-3 gap-2">
          {group.listings.map((listing) => (
            <li key={listing.id}>
              <a
                href={listing.href}
                title={listing.title}
                className="budget-photo relative block overflow-hidden rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- depoda hazır küçük boy */}
                <img
                  src={listing.cover}
                  alt={listing.title}
                  loading="lazy"
                  className="aspect-[4/3] w-full object-cover"
                />
                <span className="absolute inset-x-0 bottom-0 truncate bg-black/75 px-1.5 py-1 text-center text-[0.6875rem] font-bold tabular-nums text-white sm:text-xs">
                  {listing.price}
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          {group.count > 0 ? t('noPhotos') : t('none')}
        </p>
      )}
    </article>
  );
}
