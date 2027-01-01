'use client';

import type { PosterKind } from '@argus/config';
import { Button, cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useHydrated } from '../form-parts';
import { PosterSheet, type PosterContent, type PosterTone } from './poster-sheet';

const TONES = ['orange', 'gray', 'mono'] as const satisfies readonly PosterTone[];
const SWATCH: Readonly<Record<PosterTone, string>> = {
  orange: 'bg-[#c2410c]',
  gray: 'bg-[#2b2d36]',
  mono: 'bg-white',
};

/** Afişin ayarları ve canlı önizlemesi. Yazdırınca kâğıda yalnızca afiş çıkar. */
export function PosterStudio({
  kind,
  scans,
  price,
  ...content
}: Omit<PosterContent, 'headline' | 'price'> & {
  readonly kind: PosterKind;
  readonly price: string | null;
  readonly scans: number;
}) {
  const t = useTranslations('web.poster');
  const [tone, setTone] = useState<PosterTone>('orange');
  const [showPrice, setShowPrice] = useState(true);
  const [strips, setStrips] = useState(true);
  const hydrated = useHydrated();
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_17rem]">
      <div className="mx-auto w-full max-w-xl">
        <PosterSheet
          {...content}
          headline={t(`kind.${kind}`)}
          price={showPrice ? price : null}
          tone={tone}
          strips={strips}
        />
      </div>
      <div className="flex flex-col gap-5 max-lg:-order-1 lg:sticky lg:top-24">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold">{t('color')}</legend>
          <div className="grid grid-cols-3 gap-2">
            {TONES.map((value) => (
              <label
                key={value}
                className="flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border border-border p-2 text-center text-xs has-[:checked]:border-primary has-[:checked]:bg-muted has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
              >
                <input
                  type="radio"
                  name="poster-tone"
                  value={value}
                  checked={tone === value}
                  onChange={() => setTone(value)}
                  className="sr-only"
                />
                <span
                  aria-hidden
                  className={cn('h-8 w-full rounded-lg border border-foreground/30', SWATCH[value])}
                />
                {t(`tones.${value}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-col gap-3 text-sm">
          {price ? (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={showPrice}
                onChange={(event) => setShowPrice(event.target.checked)}
                data-testid="poster-price-toggle"
              />
              {t('showPrice')}
            </label>
          ) : null}
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={strips}
              onChange={(event) => setStrips(event.target.checked)}
              data-testid="poster-strips-toggle"
            />
            {t('showStrips')}
          </label>
        </div>
        <Button
          size="lg"
          disabled={!hydrated}
          onClick={() => window.print()}
          data-testid="poster-print"
        >
          {t('print')}
        </Button>
        <p className="text-xs text-muted-foreground">{t('printHint')}</p>
        <div className="rounded-xl bg-muted p-4 text-sm">
          <p className="text-2xl font-black tabular-nums" data-testid="poster-scans">
            {scans}
          </p>
          <p className="text-muted-foreground">{t('scans')}</p>
        </div>
      </div>
    </div>
  );
}
