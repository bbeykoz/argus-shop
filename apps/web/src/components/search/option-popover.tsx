'use client';

import { formatCount } from '@argus/i18n/client';
import type { Locale } from '@argus/types';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { optionTotal, type Total } from '../../lib/option-labels';
import { PanelActions } from './range-popover';
import { HiddenFields, ToolbarPopover, type PanelForm } from './toolbar-popover';

export interface CountedOption {
  readonly value: string;
  readonly label: string;
  readonly count: number;
}

/**
 * Seçimli alanın paneli (yakıt, vites, kasa): sayılı onay kutuları. Alan tek seçimliyse düğmedeki
 * ilan sayısı seçilenlerin toplamıdır; her ilan tek değer taşır.
 */
export function OptionPopover({
  id,
  label,
  name,
  options,
  selected,
  exclusive,
  total,
  form,
  locale,
}: {
  readonly id: string;
  readonly label: string;
  readonly name: string;
  readonly options: readonly CountedOption[];
  readonly selected: readonly string[];
  /** Her ilanda tek değer (SELECT). */
  readonly exclusive: boolean;
  /** Bu alan süzülmeden kaç ilan var; süzgeç açıkken bilinmez. */
  readonly total: Total | null;
  readonly form: PanelForm;
  readonly locale: Locale;
}) {
  const t = useTranslations('web.search.toolbar');
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set(selected));
  const labelOf = (value: string) => options.find((o) => o.value === value)?.label ?? value;
  const count = exclusive || chosen.size === 0 ? optionTotal(options, chosen, total) : null;
  // Düğmede ilk seçim ve fazlası: "Dizel +1".
  const value =
    selected.length === 0
      ? null
      : `${labelOf(selected[0]!)}${selected.length > 1 ? ` +${selected.length - 1}` : ''}`;

  return (
    <ToolbarPopover id={id} label={label} value={value}>
      <form method="get" action={form.action} className="flex flex-col gap-4 p-4 md:w-72">
        <HiddenFields form={form} />
        <ul className="-mx-2 flex max-h-80 flex-col overflow-y-auto">
          {options.map((option) => (
            <li key={option.value}>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-sm hover:bg-muted">
                <input
                  type="checkbox"
                  name={name}
                  value={option.value}
                  checked={chosen.has(option.value)}
                  onChange={(event) => {
                    const next = new Set(chosen);
                    if (event.target.checked) next.add(option.value);
                    else next.delete(option.value);
                    setChosen(next);
                  }}
                  className="size-4 accent-primary"
                />
                <span className="min-w-0 flex-1 truncate">{option.label}</span>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {formatCount(option.count, locale)}
                </span>
              </label>
            </li>
          ))}
        </ul>
        <PanelActions
          form={form}
          resettable={selected.length > 0}
          label={
            !count
              ? t('apply')
              : count.exact
                ? t('show', { count: count.value })
                : t('showMore', { count: formatCount(count.value, locale) })
          }
        />
      </form>
    </ToolbarPopover>
  );
}
