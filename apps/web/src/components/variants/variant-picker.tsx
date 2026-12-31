'use client';

import { cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { missingAxis, optionInStock, swatch } from '../../lib/variants';
import { useHydrated } from '../form-parts';
import { useVariantChoice, VARIANT_PICKER_ID } from './variant-context';

/**
 * Beden ve renk seçici (ADR-0138): renkler dolgulu daire, bedenler düğme. Tükenen seçenek üstü
 * çizili durur ama seçilebilir: alıcı hangi renkte kaldığını görür.
 */
export function VariantPicker() {
  const t = useTranslations('web.variants');
  const choice = useVariantChoice();
  const hydrated = useHydrated();
  if (!choice) return null;
  const { view, selection, choose, variant, soldOut, asked } = choice;
  const missing = missingAxis(view, selection);

  return (
    <div
      id={VARIANT_PICKER_ID}
      className="flex scroll-mt-28 flex-col gap-4"
      data-testid="variant-picker"
      data-variant={variant?.id ?? ''}
    >
      {view.axes.map((axis) => {
        const chosen = axis.options.find((option) => option.value === selection[axis.key]);
        const wanted = asked && missing?.key === axis.key;
        return (
          <fieldset
            key={axis.key}
            disabled={!hydrated}
            className={cn(
              'flex flex-col gap-2 rounded-xl',
              wanted && 'bg-warning/60 p-3 outline outline-2 outline-warning-foreground/50',
            )}
            data-testid={`variant-${axis.key}`}
          >
            <legend className="mb-2 float-left w-full text-sm">
              <span className="font-semibold">{axis.name}</span>
              {chosen ? (
                <span className="text-muted-foreground">
                  {t('chosen', { value: chosen.label })}
                </span>
              ) : null}
            </legend>
            <div className="flex flex-wrap gap-2">
              {axis.options.map((option) => {
                const inStock = optionInStock(view, selection, axis.key, option.value);
                const fill = axis.key === 'color' ? swatch(option.value) : null;
                return (
                  <label
                    key={option.value}
                    title={inStock ? option.label : t('optionSoldOut', { value: option.label })}
                    className={cn(
                      'relative flex cursor-pointer items-center justify-center border-2 border-border bg-card-solid text-sm font-semibold transition hover:border-input has-checked:border-primary has-focus-visible:ring-2 has-focus-visible:ring-ring motion-safe:hover:-translate-y-0.5',
                      fill
                        ? 'size-11 rounded-full p-1 has-checked:ring-2 has-checked:ring-primary/30'
                        : 'h-11 min-w-12 rounded-lg px-3 has-checked:bg-primary/10',
                      !inStock && 'text-muted-foreground line-through opacity-60',
                    )}
                    data-testid={`variant-${axis.key}-${option.value}`}
                    data-in-stock={inStock}
                  >
                    <input
                      type="radio"
                      name={`variant-${axis.key}`}
                      value={option.value}
                      checked={selection[axis.key] === option.value}
                      onChange={() => choose(axis.key, option.value)}
                      className="absolute inset-0 cursor-pointer opacity-0"
                    />
                    {fill ? (
                      <>
                        <span
                          aria-hidden
                          className="size-full rounded-full border border-black/15"
                          style={{ background: fill }}
                        />
                        {inStock ? null : (
                          <span
                            aria-hidden
                            className="absolute h-0.5 w-9 -rotate-45 rounded bg-danger"
                          />
                        )}
                      </>
                    ) : null}
                    <span className={fill ? 'sr-only' : undefined}>
                      {inStock ? option.label : t('optionSoldOut', { value: option.label })}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        );
      })}
      <p role="status" className="text-sm font-semibold empty:hidden" data-testid="variant-status">
        {soldOut ? (
          <span className="text-danger">{t('soldOut')}</span>
        ) : variant && variant.left !== null ? (
          <span className="text-warning-foreground">{t('left', { count: variant.left })}</span>
        ) : asked && missing ? (
          <span className="text-warning-foreground">{t('choose', { axis: missing.name })}</span>
        ) : null}
      </p>
    </div>
  );
}
