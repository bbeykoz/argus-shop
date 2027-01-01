'use client';

import { cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import type { ProductPick } from '../../lib/product-picks';
import { optionInStock, type VariantAxis } from '../../lib/variants';

/** Paketteki ürünün beden ve renk düğmeleri; seçeneksiz üründe hiçbir şey çizilmez. */
export function PickOptions({
  pick: { product, options, selection },
  onChoose,
}: {
  readonly pick: ProductPick;
  readonly onChoose: (axis: VariantAxis, value: string) => void;
}) {
  const t = useTranslations('web.multiBuy.builder');
  if (options === null) return null;
  if (options === 'loading' || options === 'gone') {
    return (
      <p
        className={cn('text-xs', options === 'gone' ? 'text-danger' : 'text-muted-foreground')}
        role="status"
      >
        {t(options)}
      </p>
    );
  }
  return options.axes.map((axis) => (
    <fieldset key={axis.key} className="flex flex-wrap items-center gap-1.5">
      <legend className="sr-only">{t('choose', { axis: axis.name, title: product.title })}</legend>
      {axis.options.map((option) => {
        const inStock = optionInStock(options, selection, axis.key, option.value);
        return (
          <label
            key={option.value}
            className={cn(
              'relative grid h-8 min-w-9 cursor-pointer place-items-center rounded-md border border-border bg-card-solid px-2 text-xs font-semibold hover:border-input has-checked:border-primary has-checked:bg-primary/15 has-focus-visible:ring-2 has-focus-visible:ring-ring',
              !inStock && 'cursor-not-allowed text-muted-foreground line-through opacity-60',
            )}
          >
            <input
              type="radio"
              name={`pick-${product.id}-${axis.key}`}
              value={option.value}
              checked={selection[axis.key] === option.value}
              disabled={!inStock}
              onChange={() => onChoose(axis.key, option.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
              data-testid={`pick-option-${option.value}`}
            />
            {option.label}
          </label>
        );
      })}
    </fieldset>
  ));
}
