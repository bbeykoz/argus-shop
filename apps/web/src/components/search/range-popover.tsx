'use client';

import {
  formatAmountInput,
  formatNumber,
  formatNumberInput,
  parseAmountInput,
  parseNumberInput,
} from '@argus/i18n/client';
import type { Locale } from '@argus/types';
import { buttonVariants, cn, Input } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { measureText, rangeLabel, type Measure } from '../../lib/range-label';
import { inRange, thumbs, valueAt, type Bucket, type Range } from '../../lib/range-slider';
import { HiddenFields, ToolbarPopover, type PanelForm } from './toolbar-popover';

/** Yazarken ya da sürüklerken her adımda istek gitmez. */
const COUNT_DELAY_MS = 250;
const SIDES = ['min', 'max'] as const;

interface Distribution {
  readonly total: { readonly value: number; readonly exact: boolean };
  readonly min: number | null;
  readonly max: number | null;
  /** Bu bilgi yazılmamış ilan sayısı. */
  readonly missing: number;
  readonly buckets: readonly (Bucket & { readonly count: number })[];
}

/**
 * Aralık seçici: dağılım çubukları, çift tutamaç, elle yazma ve hazır aralıklar. Dağılım panel
 * açılınca istenir; değer değiştikçe düğmedeki ilan sayısı yenilenir. İstek başarısızsa ya da
 * betik yoksa iki alan ve "Uygula" çalışmaya devam eder.
 */
export function RangePopover({
  id,
  label,
  attribute,
  names,
  value,
  measure,
  presets,
  search,
  form,
  locale,
}: {
  readonly id: string;
  readonly label: string;
  /** API'deki alan adı ya da `price`. */
  readonly attribute: string;
  readonly names: readonly [string, string];
  readonly value: Range;
  readonly measure: Measure;
  readonly presets: readonly { readonly label: string; readonly range: Range }[];
  /** Bu süzgeç dışındaki aramanın API sorgusu. */
  readonly search: string;
  readonly form: PanelForm;
  readonly locale: Locale;
}) {
  const t = useTranslations('web.search.toolbar');
  const money = measure.kind === 'money' ? measure.currency : null;
  const write = (number: number | undefined) =>
    number === undefined
      ? ''
      : money
        ? formatAmountInput(number, money, locale)
        : formatNumberInput(number, locale);
  const read = (text: string) =>
    (money ? parseAmountInput(text, money, locale) : parseNumberInput(text, locale)) ?? undefined;

  const [text, setText] = useState({ min: write(value.min), max: write(value.max) });
  const [data, setData] = useState<Distribution | null>(null);
  const [failed, setFailed] = useState(false);
  const [counting, setCounting] = useState(false);
  const [hovered, setHovered] = useState<number | null>(null);
  const [opened, setOpened] = useState(false);
  const loaded = useRef(false);

  const low = read(text.min);
  const high = read(text.max);
  // Ters yazılmış aralık sayfada da düzelir.
  const swapped = low !== undefined && high !== undefined && low > high;
  const from = swapped ? high : low;
  const to = swapped ? low : high;
  const range: Range = {
    ...(from === undefined ? {} : { min: from }),
    ...(to === undefined ? {} : { max: to }),
  };

  useEffect(() => {
    if (!opened) return;
    const controller = new AbortController();
    const query = new URLSearchParams(search);
    const own =
      attribute === 'price' ? ['priceMin', 'priceMax'] : SIDES.map((s) => `a.${attribute}.${s}`);
    if (from !== undefined) query.set(own[0]!, String(from));
    if (to !== undefined) query.set(own[1]!, String(to));
    const timer = setTimeout(
      () => {
        setCounting(true);
        const params = new URLSearchParams({ attribute, locale, search: query.toString() });
        fetch(`/api/search/distribution?${params}`, { signal: controller.signal })
          .then((response) =>
            response.ok ? (response.json() as Promise<Distribution>) : Promise.reject(new Error()),
          )
          .then((next) => {
            loaded.current = true;
            setData(next);
            setFailed(false);
            setCounting(false);
          })
          .catch(() => {
            if (controller.signal.aborted) return;
            setFailed(true);
            setCounting(false);
          });
      },
      loaded.current ? COUNT_DELAY_MS : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [opened, attribute, locale, search, from, to]);

  const set = (next: Range) => setText({ min: write(next.min), max: write(next.max) });
  const buckets = data?.buckets ?? [];
  const edges = buckets.length > 0 ? [...buckets.map((b) => b.from), buckets.at(-1)!.to] : [];
  const highest = Math.max(1, ...buckets.map((b) => b.count));
  const positions = thumbs(edges, range);
  const shown = hovered === null ? null : buckets[hovered];
  const fresh = data && !failed && !counting;

  return (
    <ToolbarPopover
      id={id}
      label={label}
      value={rangeLabel(value, measure, locale)}
      onOpen={() => setOpened(true)}
    >
      <form method="get" action={form.action} className="flex flex-col gap-4 p-4 md:w-96">
        <HiddenFields form={form} />

        {failed && buckets.length === 0 ? null : (
          <div>
            <div
              aria-hidden
              className="flex h-24 items-end gap-0.5 border-b border-border"
              onPointerLeave={() => setHovered(null)}
              data-testid={`spread-${id}`}
            >
              {buckets.map((bucket, index) => (
                <div
                  key={bucket.from}
                  className="group flex h-full min-w-0 flex-1 items-end"
                  onPointerEnter={() => setHovered(index)}
                >
                  <div
                    className={cn(
                      'w-full rounded-t transition-[height,background-color] duration-300 motion-reduce:transition-none',
                      inRange(bucket, range) ? 'bg-chart' : 'bg-muted-foreground/30',
                      hovered === index && 'brightness-125',
                    )}
                    style={{
                      // Tek ilan da görünsün; ilan yoksa çubuk yok.
                      height:
                        bucket.count === 0 ? 0 : `max(3px, ${(bucket.count / highest) * 100}%)`,
                    }}
                  />
                </div>
              ))}
            </div>
            {edges.length > 1 ? (
              <div className="range-slider relative h-6">
                {SIDES.map((side, i) => (
                  <input
                    key={side}
                    type="range"
                    min={0}
                    max={edges.length - 1}
                    step={1}
                    value={positions[i]}
                    onChange={(event) =>
                      set(valueAt(edges, side, Number(event.target.value), range))
                    }
                    aria-label={t(side === 'min' ? 'minOf' : 'maxOf', { name: label })}
                    aria-valuetext={
                      range[side] === undefined
                        ? t('noLimit')
                        : measureText(range[side], measure, locale)
                    }
                    data-testid={`thumb-${id}-${side}`}
                  />
                ))}
              </div>
            ) : null}
            <p className="min-h-4 text-center text-xs text-muted-foreground" aria-hidden>
              {shown
                ? t('bucket', {
                    range: rangeLabel({ min: shown.from, max: shown.to }, measure, locale) ?? '',
                    count: shown.count,
                  })
                : t('spread')}
            </p>
          </div>
        )}

        {presets.length > 0 ? (
          <div role="group" aria-label={t('presets')} className="flex flex-wrap gap-1.5">
            {presets.map((preset) => {
              const chosen = preset.range.min === range.min && preset.range.max === range.max;
              return (
                <button
                  key={preset.label}
                  type="button"
                  aria-pressed={chosen}
                  onClick={() => set(chosen ? {} : preset.range)}
                  className={cn(
                    'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
                    chosen ? 'border-primary bg-primary/15' : 'border-border',
                  )}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          {SIDES.map((side, i) => (
            <Input
              key={side}
              name={names[i]}
              inputMode="decimal"
              autoComplete="off"
              aria-label={t(side === 'min' ? 'minOf' : 'maxOf', { name: label })}
              placeholder={
                write((side === 'min' ? data?.min : data?.max) ?? undefined) || t('noLimit')
              }
              value={text[side]}
              onChange={(event) => setText({ ...text, [side]: event.target.value })}
              data-testid={`range-${id}-${side}`}
            />
          ))}
        </div>

        {data && data.missing > 0 ? (
          <p className="text-xs text-muted-foreground" data-testid={`missing-${id}`}>
            {t('missing', { count: data.missing })}
          </p>
        ) : null}

        <PanelActions
          form={form}
          resettable={value.min !== undefined || value.max !== undefined}
          label={
            fresh
              ? data.total.exact
                ? t('show', { count: data.total.value })
                : t('showMore', { count: formatNumber(data.total.value, locale) })
              : t('apply')
          }
        />
      </form>
    </ToolbarPopover>
  );
}

/** Panelin altı: "1.284 ilanı göster" ve süzgeci kaldıran bağlantı. */
export function PanelActions({
  form,
  resettable,
  label,
}: {
  readonly form: PanelForm;
  readonly resettable: boolean;
  readonly label: string;
}) {
  const t = useTranslations('web.search.toolbar');
  return (
    <div className="flex items-center gap-2">
      <button
        type="submit"
        className={cn(buttonVariants({ size: 'sm' }), 'min-h-10 flex-1 tabular-nums')}
        data-testid="panel-apply"
      >
        <span aria-live="polite">{label}</span>
      </button>
      {resettable ? (
        <a href={form.resetHref} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          {t('reset')}
        </a>
      ) : null}
    </div>
  );
}
