'use client';

import { cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { COMPARE_MAX, type CompareItem } from '../../lib/compare';
import { useCompare } from './use-compare';

/**
 * "Karşılaştır" onay kutusu (tablo satırı ve sık ızgara kartı). Liste doluyken seçili olmayan
 * ilanda kapalıdır ve nedenini söyler.
 */
export function CompareToggle({
  market,
  item,
  className,
}: {
  readonly market: string;
  readonly item: CompareItem;
  readonly className?: string;
}) {
  const t = useTranslations('web.compare');
  const { items, toggle } = useCompare(market);
  const hint = useId();
  const checked = items.some((i) => i.id === item.id);
  const full = !checked && items.length >= COMPARE_MAX;
  return (
    <label
      className={cn(
        'inline-flex cursor-pointer select-none items-center gap-1.5 rounded-full border border-border bg-card-solid/90 px-2 py-1 text-[11px] font-medium shadow-sm transition-colors hover:border-info-foreground has-[:checked]:border-info-foreground has-[:checked]:bg-info has-[:checked]:text-info-foreground has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
        className,
      )}
      title={full ? t('full', { max: COMPARE_MAX }) : undefined}
      data-testid="compare-toggle"
    >
      <input
        type="checkbox"
        className="h-3.5 w-3.5 accent-[var(--argus-info-foreground)]"
        checked={checked}
        disabled={full}
        onChange={() => toggle(item)}
        aria-describedby={full ? hint : undefined}
      />
      {t('toggle')}
      {full ? (
        <span id={hint} className="sr-only">
          {t('full', { max: COMPARE_MAX })}
        </span>
      ) : null}
    </label>
  );
}
