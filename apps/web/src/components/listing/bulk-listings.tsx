'use client';

import { formatMoney } from '@argus/i18n/client';
import type { Currency, Locale } from '@argus/types';
import { Alert, Button, Input } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useRef, useState, useTransition, type ReactNode } from 'react';
import {
  adjustPrice,
  applicable,
  BULK_ACTIONS,
  parsePercent,
  PERCENT_LIMITS,
  type BulkAction,
  type BulkItem,
  type PriceDirection,
} from '../../lib/bulk-listings';
import {
  bulkPriceAction,
  bulkTransitionAction,
  type BulkResult,
} from '../../server/actions/bulk-listings';

const CHECKBOX = 'input[type="checkbox"][name="bulk"]';
const DIRECTIONS = ['down', 'up'] as const;

/** Satırın seçim kutusu; sunucuda çizilir, durumunu `BulkListings` okur. */
export function BulkCheckbox({ id, label }: { readonly id: string; readonly label: string }) {
  return (
    <input
      type="checkbox"
      name="bulk"
      value={id}
      aria-label={label}
      className="mt-1 size-5 shrink-0 cursor-pointer accent-primary"
      data-testid="bulk-select"
    />
  );
}

/**
 * İlanlarım'da toplu işlem (göze çarpanlar 2): seçince altta çubuk açılır. Düğme, işlemin
 * seçilenlerden kaçına uygulanabildiğini yazar. Fiyat yüzdeyle değişir; onaylanan, ekranda görülen
 * yeni fiyattır.
 */
export function BulkListings({
  items,
  currency,
  locale,
  children,
}: {
  readonly items: readonly BulkItem[];
  readonly currency: Currency;
  readonly locale: Locale;
  readonly children: ReactNode;
}) {
  const t = useTranslations('web.myListings.bulk');
  const tActions = useTranslations('web.myListings.actions');
  const root = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [pricing, setPricing] = useState(false);
  const [direction, setDirection] = useState<PriceDirection>('down');
  const [percentText, setPercentText] = useState('10');
  const [result, setResult] = useState<BulkResult | null>(null);
  const [pending, start] = useTransition();

  const boxes = () => [...(root.current?.querySelectorAll<HTMLInputElement>(CHECKBOX) ?? [])];
  const read = () =>
    setSelected(
      new Set(
        boxes()
          .filter((box) => box.checked)
          .map((box) => box.value),
      ),
    );
  const selectAll = (checked: boolean) => {
    for (const box of boxes()) box.checked = checked;
    read();
  };
  const run = (task: () => Promise<BulkResult>) =>
    start(async () => {
      const outcome = await task();
      setResult(outcome);
      setPricing(false);
      selectAll(false);
    });

  const percent = parsePercent(percentText, direction);
  const priced = applicable(items, selected, 'price');
  const changes = priced.map((item) => ({
    item,
    next: percent === null ? null : adjustPrice(item.priceMinor!, percent, direction),
  }));
  const money = (amountMinor: number) => formatMoney({ amountMinor, currency }, locale);
  const transitions = BULK_ACTIONS.map((action) => ({
    action,
    targets: applicable(items, selected, action),
  })).filter(({ targets }) => targets.length > 0);
  const apply = (action: BulkAction, targets: readonly BulkItem[]) => {
    // Satılan ilan geri alınamaz: tek onayla sorulur.
    if (action === 'sold' && !window.confirm(t('confirmSold', { count: targets.length }))) return;
    run(() =>
      bulkTransitionAction(
        targets.map((item) => item.id),
        action,
      ),
    );
  };
  const failed = result?.failed ?? [];
  const names = new Map(items.map((item) => [item.id, item.title]));

  return (
    <div ref={root} className="flex flex-col gap-3">
      <label className="flex w-fit cursor-pointer items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={items.length > 0 && selected.size === items.length}
          onChange={(event) => selectAll(event.target.checked)}
          className="size-5 accent-primary"
          data-testid="bulk-all"
        />
        {t('all')}
      </label>
      {result && result.done > 0 ? (
        <Alert tone="success" data-testid="bulk-done">
          {t('done', { count: result.done })}
        </Alert>
      ) : null}
      {failed.length > 0 ? (
        <Alert tone="danger" data-testid="bulk-failed">
          <p>{t('failed', { count: failed.length })}</p>
          <ul className="list-inside list-disc">
            {failed.map((row) => (
              <li key={row.id}>
                <strong>{names.get(row.id)}</strong> {row.message}
              </li>
            ))}
          </ul>
        </Alert>
      ) : null}
      <div onChange={read}>{children}</div>
      {selected.size > 0 ? (
        <div
          role="region"
          aria-label={t('label')}
          data-bottom-bar
          data-testid="bulk-bar"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card-solid p-3 shadow-[0_-8px_24px_rgb(0_0_0/0.3)] lg:bottom-4 lg:left-1/2 lg:right-auto lg:w-max lg:max-w-[calc(100vw-2rem)] lg:-translate-x-1/2 lg:rounded-2xl lg:border"
        >
          {pricing ? (
            <form
              className="flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                const rows = changes.flatMap(({ item, next }) =>
                  next === null ? [] : [{ id: item.id, priceMinor: next }],
                );
                if (rows.length > 0) run(() => bulkPriceAction(rows));
              }}
            >
              <div className="flex flex-wrap items-center gap-3">
                <fieldset className="flex gap-1">
                  <legend className="sr-only">{t('direction')}</legend>
                  {DIRECTIONS.map((value) => (
                    <label
                      key={value}
                      className="cursor-pointer rounded-full bg-muted px-3 py-1.5 text-sm font-medium has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring"
                    >
                      <input
                        type="radio"
                        name="direction"
                        value={value}
                        checked={direction === value}
                        onChange={() => setDirection(value)}
                        className="sr-only"
                      />
                      {t(value)}
                    </label>
                  ))}
                </fieldset>
                <label className="flex items-center gap-2 text-sm font-medium">
                  {t('percent')}
                  <Input
                    inputMode="numeric"
                    value={percentText}
                    onChange={(event) => setPercentText(event.target.value)}
                    aria-invalid={percent === null ? true : undefined}
                    aria-describedby="bulk-price-note"
                    className="w-20"
                    data-testid="bulk-percent"
                  />
                </label>
              </div>
              {percent === null ? (
                <p id="bulk-price-note" role="alert" className="text-sm text-danger">
                  {t('percentInvalid', { max: PERCENT_LIMITS[direction] })}
                </p>
              ) : (
                <ul
                  id="bulk-price-note"
                  className="max-h-32 overflow-auto text-sm"
                  data-testid="bulk-preview"
                >
                  {changes.map(({ item, next }) => (
                    <li key={item.id} className="flex flex-wrap gap-x-2">
                      <span className="max-w-56 truncate">{item.title}</span>
                      <s className="text-muted-foreground">{money(item.priceMinor!)}</s>
                      <strong>{next === null ? null : money(next)}</strong>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex gap-2">
                <Button
                  type="submit"
                  size="sm"
                  disabled={pending || percent === null || changes.length === 0}
                  aria-busy={pending}
                  data-testid="bulk-price-apply"
                >
                  {t('apply', { count: changes.length })}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setPricing(false)}>
                  {t('cancel')}
                </Button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 text-sm font-semibold" aria-live="polite">
                {t('selected', { count: selected.size })}
              </span>
              {priced.length > 0 ? (
                <Button
                  size="sm"
                  disabled={pending}
                  onClick={() => setPricing(true)}
                  data-testid="bulk-price"
                >
                  {t('button', { label: t('price'), count: priced.length })}
                </Button>
              ) : null}
              {transitions.map(({ action, targets }) => (
                <Button
                  key={action}
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  aria-busy={pending}
                  onClick={() => apply(action, targets)}
                  data-testid={`bulk-${action}`}
                >
                  {t('button', { label: tActions(action), count: targets.length })}
                </Button>
              ))}
              <Button
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() => selectAll(false)}
                data-testid="bulk-clear"
              >
                {t('clear')}
              </Button>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
