'use client';

import { formatCount } from '@argus/i18n/client';
import type { Locale } from '@argus/types';
import { buttonVariants, cn, Field, Select } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import type { FinderCategory } from '../../lib/category-landing';
import { filterAttributes } from '../../lib/filter-attributes';
import type { CategorySchema } from '../../lib/listing-api';
import {
  apiQuery,
  paramNames,
  pathAttributes,
  type AttributeFilter,
  type SearchState,
} from '../../lib/search-url';
import { categorySchemaAction } from '../../server/actions/listings';
import { useHydrated } from '../form-parts';
import { useDependentOptions } from '../listing/use-dependent-options';
import { VehicleOutline } from './vehicle-outline';

const COUNT_DELAY_MS = 200;
/** Yıl listesinin en eskisi; daha eskisi için sonuç sayfasındaki aralık kullanılır. */
const YEARS = 45;
/** Göstergenin ibre açıları. */
const DIAL = { from: -120, to: 120 } as const;

/**
 * "Aracını bul" (giydirme b3): araç türü, marka → seri → model ve yıl. Seçim değiştikçe gösterge
 * uyan ilan sayısını gösterir. Düz GET formudur; sonuç, kategori sayfasının paylaşılabilir adresidir.
 */
export function VehicleFinder({
  categories,
  schema,
  optionKey,
  rangeKey,
  year,
  locale,
}: {
  readonly categories: readonly FinderCategory[];
  /** İlk sekmenin alanları; diğerleri seçilince istenir. */
  readonly schema: CategorySchema;
  readonly optionKey: string;
  readonly rangeKey: string;
  readonly year: number;
  readonly locale: Locale;
}) {
  const t = useTranslations('web.search.finder');
  const [current, setCurrent] = useState(categories[0]!);
  const [schemas, setSchemas] = useState<Readonly<Record<string, CategorySchema | 'failed'>>>({
    [schema.categoryId]: schema,
  });
  const loaded = schemas[current.id];

  async function choose(category: FinderCategory) {
    setCurrent(category);
    if (schemas[category.id] && schemas[category.id] !== 'failed') return;
    const next = await categorySchemaAction(category.id).catch(() => null);
    setSchemas((known) => ({ ...known, [category.id]: next ?? 'failed' }));
  }

  return (
    <section
      aria-labelledby="finder-title"
      className="finder relative overflow-hidden rounded-2xl border border-border bg-card-solid"
      data-testid="vehicle-finder"
    >
      <div className="flex flex-col gap-5 p-5 sm:p-7">
        <header>
          <h2 id="finder-title" className="text-2xl font-extrabold tracking-tight sm:text-3xl">
            {t('title')}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{t('lead')}</p>
        </header>
        <div role="group" aria-label={t('kind')} className="flex flex-wrap gap-2">
          {categories.map((category) => (
            <button
              key={category.id}
              type="button"
              aria-pressed={category.id === current.id}
              onClick={() => void choose(category)}
              className={cn(
                'rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors hover:border-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
                category.id === current.id
                  ? 'border-foreground bg-foreground text-background'
                  : 'border-border bg-muted',
              )}
              data-testid={`finder-${category.key}`}
            >
              {category.name}
            </button>
          ))}
        </div>
        {loaded === 'failed' ? (
          <p className="text-sm">
            {t('failed')}{' '}
            <button
              type="button"
              className="font-semibold text-accent underline"
              onClick={() => void choose(current)}
            >
              {t('retry')}
            </button>
          </p>
        ) : (
          <FinderForm
            // Tür değişince seçimler sıfırlanır: listeler türe göre değişir.
            key={`${current.id}:${loaded ? 'ready' : 'loading'}`}
            category={current}
            schema={loaded ?? null}
            optionKey={optionKey}
            rangeKey={rangeKey}
            year={year}
            locale={locale}
          />
        )}
      </div>
    </section>
  );
}

function FinderForm({
  category,
  schema,
  optionKey,
  rangeKey,
  year,
  locale,
}: {
  readonly category: FinderCategory;
  readonly schema: CategorySchema | null;
  readonly optionKey: string;
  readonly rangeKey: string;
  readonly year: number;
  readonly locale: Locale;
}) {
  const t = useTranslations('web.search.finder');
  const attributes = useMemo(() => filterAttributes(schema), [schema]);
  const names = useMemo(() => paramNames(attributes), [attributes]);
  const steps = useMemo(() => {
    const chain = pathAttributes(attributes);
    return chain.length > 0 ? chain : attributes.filter((a) => a.key === optionKey);
  }, [attributes, optionKey]);
  const hasRange = attributes.some((a) => a.key === rangeKey);

  const [values, setValues] = useState<Readonly<Record<string, string>>>({});
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const valueOf = (key: string) => values[key] ?? '';
  const lists = useDependentOptions(category.id, steps, valueOf);
  // Hidrasyondan önce kilitli: erken seçim kaybolur, sonraki liste hiç açılmazdı.
  const hydrated = useHydrated();

  function set(key: string, value: string) {
    const index = steps.findIndex((s) => s.key === key);
    const kept = Object.fromEntries(steps.slice(0, index).map((s) => [s.key, valueOf(s.key)]));
    setValues({ ...kept, [key]: value });
  }

  const search = useMemo(() => {
    const years = [from, to]
      .filter(Boolean)
      .map(Number)
      .sort((a, b) => a - b);
    const range: AttributeFilter = {
      ...(from ? { min: years[0]! } : {}),
      ...(to ? { max: years.at(-1)! } : {}),
    };
    const state: SearchState = {
      categoryId: category.id,
      attributes: {
        ...Object.fromEntries(
          Object.entries(values)
            .filter(([, value]) => value)
            .map(([key, value]) => [key, { values: [value] }]),
        ),
        ...(from || to ? { [rangeKey]: range } : {}),
      },
    };
    const query = apiQuery(state, 1);
    query.delete('size');
    return query.toString();
  }, [category.id, values, from, to, rangeKey]);

  const [total, setTotal] = useState<{ value: number; exact: boolean }>({
    value: category.count,
    exact: true,
  });
  const untouched = !from && !to && Object.values(values).every((v) => !v);
  useEffect(() => {
    if (untouched) {
      setTotal({ value: category.count, exact: true });
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ attribute: 'price', locale, search });
      fetch(`/api/search/distribution?${params}`, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
        .then((data: { total: { value: number; exact: boolean } }) => setTotal(data.total))
        // Sayı gelmezse gösterge son değerde kalır; form çalışmaya devam eder.
        .catch(() => undefined);
    }, COUNT_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [untouched, category.count, locale, search]);

  const yearFields = [
    { side: 'min', label: t('yearFrom'), value: from, update: setFrom },
    { side: 'max', label: t('yearTo'), value: to, update: setTo },
  ];
  const years = Array.from({ length: YEARS }, (_, i) => String(year + 1 - i));
  return (
    <form
      method="get"
      action={category.href}
      className="grid gap-6 lg:grid-cols-[1fr_17rem] lg:items-center"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {steps.map((step) => {
          const list = step.dependsOn ? lists.of(step.key) : null;
          const options =
            list?.options ?? schema?.attributes.find((a) => a.key === step.key)?.options ?? [];
          const id = `finder-${step.key}`;
          return (
            <Field key={step.key} id={id} label={step.name}>
              <Select
                id={id}
                name={names.get(step.key)}
                value={valueOf(step.key)}
                disabled={!hydrated || (list !== null && options.length === 0)}
                onChange={(event) => set(step.key, event.target.value)}
                className={cn(list?.status === 'loading' && 'animate-pulse')}
              >
                <option value="">{t('any')}</option>
                {options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
              {list?.status === 'failed' ? (
                <button
                  type="button"
                  className="mt-1 self-start text-xs font-semibold text-accent underline"
                  onClick={() => lists.retry(step.key)}
                >
                  {t('retry')}
                </button>
              ) : null}
            </Field>
          );
        })}
        {hasRange ? (
          <div className="grid grid-cols-2 gap-2">
            {yearFields.map(({ side, label, value, update }) => (
              <Field key={side} id={`finder-year-${side}`} label={label}>
                <Select
                  id={`finder-year-${side}`}
                  name={`${names.get(rangeKey)}_${side}`}
                  value={value}
                  disabled={!hydrated}
                  onChange={(event) => update(event.target.value)}
                >
                  <option value="">{t('any')}</option>
                  {years.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </Select>
              </Field>
            ))}
          </div>
        ) : null}
      </div>
      <div className="flex flex-col items-center gap-3">
        <Dial total={total} full={category.count} locale={locale} vehicle={category.key} />
        <button
          type="submit"
          className={cn(buttonVariants({ size: 'lg' }), 'w-full')}
          data-testid="finder-submit"
        >
          {t('go')}
        </button>
      </div>
    </form>
  );
}

/** Uyan ilan sayısını gösteren kadran: ibre logaritmik, az ilanda da farkı görünür. */
function Dial({
  total,
  full,
  locale,
  vehicle,
}: {
  readonly total: { readonly value: number; readonly exact: boolean };
  readonly full: number;
  readonly locale: Locale;
  readonly vehicle: string;
}) {
  const t = useTranslations('web.search.finder');
  const share = full > 0 ? Math.min(1, Math.log1p(total.value) / Math.log1p(full)) : 0;
  const angle = DIAL.from + (DIAL.to - DIAL.from) * share;
  const ticks = Array.from({ length: 25 }, (_, i) => DIAL.from + (i * (DIAL.to - DIAL.from)) / 24);
  return (
    <div className="relative w-full max-w-64">
      <svg viewBox="0 0 200 150" aria-hidden className="w-full">
        {ticks.map((tick, i) => (
          <line
            key={tick}
            x1={100}
            y1={i % 6 === 0 ? 12 : 15}
            x2={100}
            y2={i % 6 === 0 ? 26 : 22}
            transform={`rotate(${tick} 100 100)`}
            strokeWidth={i % 6 === 0 ? 3 : 1.5}
            strokeLinecap="round"
            className={cn(
              'transition-[stroke] duration-500 motion-reduce:transition-none',
              tick <= angle + 0.5 ? 'stroke-primary' : 'stroke-input',
            )}
          />
        ))}
        <g
          className="transition-transform duration-700 ease-out motion-reduce:transition-none"
          style={{ transform: `rotate(${angle}deg)`, transformOrigin: '100px 100px' }}
        >
          <path d="M97.5 58L100 30l2.5 28z" className="fill-danger" />
        </g>
      </svg>
      <div className="absolute inset-x-0 top-[42%] flex flex-col items-center">
        <VehicleOutline vehicle={vehicle} className="h-8 text-muted-foreground" />
        <p aria-live="polite" className="text-center leading-tight">
          <span className="text-2xl font-extrabold tabular-nums" data-testid="finder-count">
            {formatCount(total.value, locale)}
            {total.exact ? '' : '+'}
          </span>{' '}
          <span className="text-xs text-muted-foreground">
            {t('listings', { count: total.value })}
          </span>
        </p>
      </div>
    </div>
  );
}
