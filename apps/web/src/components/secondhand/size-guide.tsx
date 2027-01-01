'use client';

import {
  suggestSize,
  type SizeGuide as Guide,
  type SizeMeasure,
  type SizeRange,
} from '@argus/config';
import { formatNumber, parseNumberInput } from '@argus/i18n/client';
import type { Locale } from '@argus/types';
import { Button, cn, Input, Label } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useId, useRef, useState } from 'react';
import { useRouter } from '../../i18n/navigation';
import { sizeCookie, sizeLabel as shown, sizesInCookies, withSize } from '../../lib/size-profile';

const rangeText = (range: SizeRange, locale: Locale) =>
  range.map((cm) => formatNumber(cm, locale)).join('–');

/**
 * Beden tablosu (rakip 1, ADR-0118): bedenin diğer ülkelerdeki karşılığı ve ölçüsü, ilanın bedeni
 * vurgulu. Ölçülerini yazan kullanıcıya uyan bedeni söyler; ölçüler tarayıcıdan çıkmaz.
 */
export function SizeGuide({
  guide,
  current,
  locale,
}: {
  readonly guide: Guide;
  /** İlanın bedeni (katalog değeri). */
  readonly current: string | null;
  readonly locale: Locale;
}) {
  const t = useTranslations('web.product.sizeGuide');
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [texts, setTexts] = useState<Partial<Record<SizeMeasure, string>>>({});
  const measured = Object.fromEntries(
    guide.measures.flatMap((measure) => {
      const value = parseNumberInput(texts[measure] ?? '', locale);
      return value === null ? [] : [[measure, value]];
    }),
  ) as Partial<Record<SizeMeasure, number>>;
  const [saved, setSaved] = useState<string | null>(null);
  const router = useRouter();
  const asked = Object.keys(measured).length > 0;
  const fit = suggestSize(guide, measured);
  // Ayakkabıda beden zaten Avrupa numarasıdır; sütun yinelenmez.
  const withEu = guide.rows.some((row) => row.eu !== row.size);

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-semibold text-info-foreground underline underline-offset-4 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        data-testid="size-guide-open"
      >
        <svg
          aria-hidden
          viewBox="0 0 20 20"
          width={14}
          height={14}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
        >
          <path d="M2 7h16v6H2zM5.5 7v3M9 7v3M12.5 7v3M16 7v3" />
        </svg>
        {t('open')}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={`${id}-title`}
        className="m-auto w-[min(38rem,calc(100vw-2rem))] rounded-2xl border border-border bg-card-solid p-0 text-foreground backdrop:bg-black/60"
        data-testid="size-guide"
      >
        <div className="flex flex-col gap-5 p-5">
          <h2 id={`${id}-title`} className="text-lg font-semibold">
            {t(`title.${guide.id}`)}
          </h2>

          <section
            aria-labelledby={`${id}-finder`}
            className="flex flex-col gap-3 rounded-xl border border-border bg-muted/40 p-4"
          >
            <h3 id={`${id}-finder`} className="text-sm font-semibold">
              {t('finder')}
            </h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {guide.measures.map((measure) => (
                <div key={measure} className="flex flex-col gap-1.5">
                  <Label htmlFor={`${id}-${measure}`}>{t(`measureCm.${measure}`)}</Label>
                  <Input
                    id={`${id}-${measure}`}
                    inputMode="decimal"
                    value={texts[measure] ?? ''}
                    onChange={(event) => setTexts({ ...texts, [measure]: event.target.value })}
                    data-testid={`size-${measure}`}
                  />
                </div>
              ))}
            </div>
            <p className="min-h-5 text-sm" aria-live="polite" data-testid="size-suggestion">
              {!asked ? (
                <span className="text-muted-foreground">{t('finderHint')}</span>
              ) : fit ? (
                <strong className={fit.size === current ? 'text-trust' : undefined}>
                  {t(fit.size === current ? 'fitsThis' : 'fits', { size: shown(fit.size) })}
                </strong>
              ) : (
                t('noFit')
              )}
            </p>
            {fit ? (
              <div className="flex items-center gap-3">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={saved === fit.size}
                  onClick={() => {
                    document.cookie = sizeCookie(
                      withSize(sizesInCookies(document.cookie), guide.id, fit.size),
                    );
                    setSaved(fit.size);
                    router.refresh();
                  }}
                  data-testid="size-save"
                >
                  {t(saved === fit.size ? 'saved' : 'saveMine')}
                </Button>
              </div>
            ) : null}
          </section>

          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t('open')}>
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="py-1.5 pl-2 pr-3 font-medium">
                    {t('size')}
                  </th>
                  {withEu ? (
                    <th scope="col" className="pr-3 font-medium">
                      {t('eu')}
                    </th>
                  ) : null}
                  <th scope="col" className="pr-3 font-medium">
                    {t('uk')}
                  </th>
                  <th scope="col" className="pr-3 font-medium">
                    {t('us')}
                  </th>
                  {guide.measures.map((measure) => (
                    <th key={measure} scope="col" className="pr-3 font-medium">
                      {t(`measureCm.${measure}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {guide.rows.map((row) => (
                  <tr
                    key={row.size}
                    className={cn(
                      'border-t border-border',
                      row.size === current && 'bg-chart/15 font-semibold',
                    )}
                    data-current={row.size === current}
                  >
                    <th scope="row" className="py-2 pl-2 pr-3 text-left font-semibold">
                      {shown(row.size)}
                      {row.size === current ? (
                        <span className="ml-2 text-xs font-medium text-info-foreground">
                          {t('thisItem')}
                        </span>
                      ) : null}
                    </th>
                    {withEu ? <td className="pr-3">{row.eu}</td> : null}
                    <td className="pr-3">{row.uk}</td>
                    <td className="pr-3">{row.us}</td>
                    {guide.measures.map((measure) => (
                      <td key={measure} className="whitespace-nowrap pr-3">
                        {rangeText(row.cm[measure]!, locale)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">{t('note')}</p>
          <Button variant="outline" onClick={() => dialog.current?.close()}>
            {t('close')}
          </Button>
        </div>
      </dialog>
    </>
  );
}
