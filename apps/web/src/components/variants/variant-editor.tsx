'use client';

import { Button, Card, cn, Input } from '@argus/ui';
import { useTranslations } from 'next-intl';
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

/**
 * Satıcının beden ve renk tablosu (ADR-0138): değerler düğmeyle seçilir, her birleşimin stoğu ayrı
 * yazılır. Boş bırakılan birleşim satılmaz. Bu arada satış olduysa sayfa güncel sayıyla çizilir ve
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
  const hydrated = useHydrated();
  const [picked, setPicked] = useState(() => pickedOf(view));
  const [stocks, setStocks] = useState(() => stocksOf(view));
  // Kayıttan veya bu arada olan satıştan sonra tablo sunucudaki sayılarla yeniden dolar.
  const stamp = view.items.map((item) => `${item.id}.${item.stock}`).join();
  const [shown, setShown] = useState(stamp);
  if (shown !== stamp) {
    setShown(stamp);
    setPicked(pickedOf(view));
    setStocks(stocksOf(view));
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
  const total = rows.reduce((sum, row) => sum + (Number(stocks[draftKey(row)]) || 0), 0);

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
      rows.map((row) => ({ ...row, stock: stocks[draftKey(row)] ?? '' })),
      view.maxStock,
    );
    if (!items || (rows.length > 0 && items.length === 0)) {
      setMessage({ ok: false, text: t(items ? 'stockMissing' : 'stockInvalid') });
      return;
    }
    startTransition(async () => {
      const result = await saveVariantsAction(listingId, {
        items,
        expected: Object.fromEntries(view.items.map((item) => [item.id, item.stock])),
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
          <ul className="grid gap-2 sm:grid-cols-2" data-testid="variant-rows">
            {rows.map((row) => {
              const key = draftKey(row);
              const name = [
                row.size && label('size', row.size),
                row.color && label('color', row.color),
              ]
                .filter(Boolean)
                .join(', ');
              const value = stocks[key] ?? '';
              return (
                <li
                  key={key}
                  className={cn(
                    'flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2',
                    value.trim() === '' && 'border-dashed',
                  )}
                >
                  <span className="text-sm font-medium">{name}</span>
                  <Input
                    value={value}
                    onChange={(event) =>
                      setStocks((now) => ({ ...now, [key]: event.target.value }))
                    }
                    inputMode="numeric"
                    placeholder="–"
                    aria-label={t('stockOf', { name })}
                    className="h-9 w-24 text-right"
                    data-testid={`variant-stock-${row.size}-${row.color}`}
                  />
                </li>
              );
            })}
          </ul>
          <p className="text-sm text-muted-foreground" data-testid="variant-total">
            {t('total', { count: total })}
          </p>
        </div>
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
