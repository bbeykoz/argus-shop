'use client';

import { formatAmountInput, formatPrice, parseAmountInput } from '@argus/i18n/client';
import type { Locale } from '@argus/types';
import { Button, Card, cn, Input, Select } from '@argus/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import {
  draftKey,
  swatch,
  variantGrid,
  variantPayload,
  type VariantAxis,
  type VariantEditorView,
} from '../../lib/variants';
import { saveVariantsAction } from '../../server/actions/variants';
import { useHydrated } from '../form-parts';

type Picked = Readonly<Record<VariantAxis, ReadonlySet<string>>>;

const pickedOf = ({ items }: VariantEditorView): Picked => ({
  size: new Set(items.map((item) => item.size).filter(Boolean)),
  color: new Set(items.map((item) => item.color).filter(Boolean)),
});
const stocksOf = ({ items }: VariantEditorView): Readonly<Record<string, string>> =>
  Object.fromEntries(items.map((item) => [draftKey(item), String(item.stock)]));
const extrasOf = (
  { items, price }: VariantEditorView,
  locale: Locale,
): Readonly<Record<string, string>> =>
  Object.fromEntries(
    items.flatMap((item) =>
      price && item.extraMinor > 0
        ? [[draftKey(item), formatAmountInput(item.extraMinor, price.currency, locale)]]
        : [],
    ),
  );
const photoColorsOf = ({ photos }: VariantEditorView): Readonly<Record<string, string>> =>
  Object.fromEntries(photos.flatMap(({ id, color }) => (color ? [[id, color]] : [])));

/**
 * Satıcının beden ve renk tablosu (ADR-0138): değerler düğmeyle seçilir, her birleşimin stoğu ayrı
 * yazılır. Boş bırakılan birleşim satılmaz. Pahalı seçeneğe fiyat farkı yazılır, fotoğraf gösterdiği
 * renge bağlanır (ADR-0152). Bu arada satış olduysa sayfa güncel sayıyla çizilir ve
 * satıcı yeniden kaydeder.
 */
export function VariantEditor({
  listingId,
  view,
}: {
  readonly listingId: string;
  readonly view: VariantEditorView;
}) {
  const t = useTranslations('web.variants.editor');
  const locale = useLocale() as Locale;
  const hydrated = useHydrated();
  const [picked, setPicked] = useState(() => pickedOf(view));
  const [stocks, setStocks] = useState(() => stocksOf(view));
  const [extras, setExtras] = useState(() => extrasOf(view, locale));
  const [photoColors, setPhotoColors] = useState(() => photoColorsOf(view));
  // Kayıttan veya bu arada olan satıştan sonra tablo sunucudaki sayılarla yeniden dolar.
  const stamp = [
    ...view.items.map((item) => `${item.id}.${item.stock}.${item.extraMinor}`),
    ...view.photos.map((photo) => `${photo.id}.${photo.color}`),
  ].join();
  const [shown, setShown] = useState(stamp);
  if (shown !== stamp) {
    setShown(stamp);
    setPicked(pickedOf(view));
    setStocks(stocksOf(view));
    setExtras(extrasOf(view, locale));
    setPhotoColors(photoColorsOf(view));
  }
  const [fill, setFill] = useState('');
  const [message, setMessage] = useState<{ readonly ok: boolean; readonly text: string } | null>(
    null,
  );
  const [pending, startTransition] = useTransition();
  const rows = variantGrid(view.axes, picked);
  const tooMany = rows.length > view.maxVariants;
  const label = (key: VariantAxis, value: string) =>
    view.axes.find((axis) => axis.key === key)?.options.find((o) => o.value === value)?.label ??
    value;
  const nameOf = (row: (typeof rows)[number]) =>
    [row.size && label('size', row.size), row.color && label('color', row.color)]
      .filter(Boolean)
      .join(', ');
  const total = rows.reduce((sum, row) => sum + (Number(stocks[draftKey(row)]) || 0), 0);

  const { price } = view;
  const amount = (text: string) => price && parseAmountInput(text, price.currency, locale);
  /** Farkla birlikte fiyat; fark okunamıyorsa boş. */
  const priceText = (extra: string) => {
    const extraMinor = extra.trim() === '' ? 0 : amount(extra);
    return price && extraMinor !== null
      ? formatPrice({ ...price, amountMinor: price.amountMinor + extraMinor }, locale)
      : '';
  };
  const colors =
    view.axes
      .find((axis) => axis.key === 'color')
      ?.options.filter((option) => picked.color.has(option.value)) ?? [];

  const toggle = (axis: VariantAxis, value: string) => {
    setMessage(null);
    setPicked((now) => {
      const next = new Set(now[axis]);
      if (!next.delete(value)) next.add(value);
      return { ...now, [axis]: next };
    });
  };
  const save = () => {
    const items = variantPayload(
      rows.map((row) => ({
        ...row,
        stock: stocks[draftKey(row)] ?? '',
        extra: extras[draftKey(row)] ?? '',
      })),
      view.maxStock,
      amount,
    );
    if (typeof items === 'string') {
      setMessage({ ok: false, text: t(items) });
      return;
    }
    const sold = new Set(items.map((item) => item.color));
    startTransition(async () => {
      const result = await saveVariantsAction(listingId, {
        items,
        expected: Object.fromEntries(view.items.map((item) => [item.id, item.stock])),
        photos: Object.fromEntries(
          Object.entries(photoColors).filter(([, color]) => sold.has(color)),
        ),
      });
      setMessage({ ok: result.status === 'success', text: result.message ?? '' });
    });
  };

  return (
    <Card className="flex flex-col gap-5" data-testid="variant-editor">
      <div className="flex flex-col gap-1">
        <h2 className="font-semibold">{t('title')}</h2>
        <p className="text-sm text-muted-foreground">{t('hint')}</p>
      </div>
      {view.axes.map((axis) => (
        <fieldset key={axis.key} disabled={!hydrated || pending} className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold">{axis.name}</legend>
          <div className="flex flex-wrap gap-2">
            {axis.options.map((option) => {
              const dot = axis.key === 'color' ? swatch(option.value) : null;
              return (
                <label
                  key={option.value}
                  className="flex h-10 cursor-pointer items-center gap-2 rounded-lg border-2 border-border px-3 text-sm font-medium transition-colors hover:border-input has-checked:border-primary has-checked:bg-primary/10 has-focus-visible:ring-2 has-focus-visible:ring-ring"
                  data-testid={`variant-pick-${axis.key}-${option.value}`}
                >
                  <input
                    type="checkbox"
                    checked={picked[axis.key].has(option.value)}
                    onChange={() => toggle(axis.key, option.value)}
                    className="sr-only"
                  />
                  {dot ? (
                    <span
                      aria-hidden
                      className="size-4 rounded-full border border-black/15"
                      style={{ background: dot }}
                    />
                  ) : null}
                  {option.label}
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
      {rows.length > 0 && !tooMany ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              {t('fill')}
              <Input
                value={fill}
                onChange={(event) => setFill(event.target.value)}
                inputMode="numeric"
                className="h-9 w-24"
                data-testid="variant-fill"
              />
            </label>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!/^\d+$/.test(fill.trim())}
              onClick={() =>
                setStocks((now) => ({
                  ...now,
                  ...Object.fromEntries(rows.map((row) => [draftKey(row), fill.trim()])),
                }))
              }
              data-testid="variant-fill-all"
            >
              {t('fillAll')}
            </Button>
          </div>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2" data-testid="variant-rows">
            {rows.map((row) => {
              const key = draftKey(row);
              const name = nameOf(row);
              const value = stocks[key] ?? '';
              const extra = extras[key] ?? '';
              return (
                <li
                  key={key}
                  className={cn(
                    'flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 sm:gap-3',
                    value.trim() === '' && 'border-dashed',
                  )}
                >
                  <span className="flex min-w-0 flex-1 flex-col text-sm font-medium">
                    {name}
                    {price ? (
                      <span
                        className={cn(
                          'text-xs tabular-nums',
                          extra.trim() ? 'font-semibold text-price' : 'text-muted-foreground',
                        )}
                        data-testid={`variant-price-${row.size}-${row.color}`}
                      >
                        {priceText(extra)}
                      </span>
                    ) : null}
                  </span>
                  {price ? (
                    <label className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                      {t('extra')}
                      <Input
                        value={extra}
                        onChange={(event) =>
                          setExtras((now) => ({ ...now, [key]: event.target.value }))
                        }
                        inputMode="decimal"
                        placeholder="0"
                        aria-label={t('extraOf', { name })}
                        className="h-9 w-16 px-2 text-right sm:w-20 sm:px-3"
                        data-testid={`variant-extra-${row.size}-${row.color}`}
                      />
                    </label>
                  ) : null}
                  <label className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                    {t('stock')}
                    <Input
                      value={value}
                      onChange={(event) =>
                        setStocks((now) => ({ ...now, [key]: event.target.value }))
                      }
                      inputMode="numeric"
                      placeholder="–"
                      aria-label={t('stockOf', { name })}
                      className="h-9 w-16 px-2 text-right sm:w-20 sm:px-3"
                      data-testid={`variant-stock-${row.size}-${row.color}`}
                    />
                  </label>
                </li>
              );
            })}
          </ul>
          <p className="text-sm text-muted-foreground" data-testid="variant-total">
            {t('total', { count: total })}
          </p>
        </div>
      ) : null}
      {colors.length > 0 && view.photos.length > 0 ? (
        <fieldset
          disabled={!hydrated || pending}
          className="flex min-w-0 flex-col gap-2"
          data-testid="variant-photos"
        >
          <legend className="mb-1 text-sm font-semibold">{t('photos.title')}</legend>
          <p className="text-sm text-muted-foreground">{t('photos.hint')}</p>
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5">
            {view.photos.map((photo, i) => (
              <li key={photo.id} className="flex flex-col gap-1.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo.thumb}
                  alt={t('photos.alt', { number: i + 1 })}
                  width={120}
                  height={120}
                  loading="lazy"
                  className="aspect-square w-full rounded-lg bg-muted object-cover"
                />
                <Select
                  value={
                    colors.some((color) => color.value === photoColors[photo.id])
                      ? photoColors[photo.id]
                      : ''
                  }
                  onChange={(event) =>
                    setPhotoColors((now) => ({ ...now, [photo.id]: event.target.value }))
                  }
                  aria-label={t('photos.colorOf', { number: i + 1 })}
                  className="h-9 text-xs"
                  data-testid={`variant-photo-${i + 1}`}
                >
                  <option value="">{t('photos.all')}</option>
                  {colors.map((color) => (
                    <option key={color.value} value={color.value}>
                      {color.label}
                    </option>
                  ))}
                </Select>
              </li>
            ))}
          </ul>
        </fieldset>
      ) : null}
      {tooMany ? (
        <p role="alert" className="text-sm text-danger">
          {t('tooMany', { max: view.maxVariants })}
        </p>
      ) : null}
      {rows.length === 0 && view.items.length > 0 ? (
        <p className="text-sm text-warning-foreground">{t('removing')}</p>
      ) : null}
      <p
        role="status"
        className={cn(
          'text-sm font-medium empty:hidden',
          message?.ok ? 'text-trust' : 'text-danger',
        )}
        data-testid="variant-message"
      >
        {message?.text}
      </p>
      <Button
        type="button"
        className="self-start"
        disabled={!hydrated || pending || tooMany || (rows.length === 0 && view.items.length === 0)}
        aria-busy={pending}
        onClick={save}
        data-testid="variant-save"
      >
        {t('save')}
      </Button>
    </Card>
  );
}
