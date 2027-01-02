import { SKIN_EXTERIORS } from '@argus/config';
import { formatNumberInput } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { skinOfListing } from '../../lib/game-detail';

/** Az aşınmıştan çok aşınmışa: yeşilden kırmızıya. */
const TONES = ['bg-[#2fbf71]', 'bg-[#8bc34a]', 'bg-[#f2c037]', 'bg-[#f08a3c]', 'bg-[#e5484d]'];

/**
 * Skinin aşınma çubuğu (ADR-0150): beş dış görünüm sınıfı gerçek aralıklarıyla, satıcının yazdığı
 * değer işaretle. Değer yazılmamışsa yalnızca sınıf vurgulanır.
 */
export async function WearBar({
  skin: { exterior, name, wear },
  locale,
}: {
  readonly skin: NonNullable<ReturnType<typeof skinOfListing>>;
  readonly locale: Locale;
}) {
  const t = await getTranslations('web.games.wear');
  return (
    <section
      aria-labelledby="wear"
      className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4"
      data-testid="wear-bar"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="wear" className="text-sm font-semibold">
          {t('title')}
        </h2>
        <p className="text-sm font-bold" data-testid="wear-exterior">
          {name}
        </p>
      </div>
      <div className="relative pt-3">
        {wear === null ? null : (
          <span
            aria-hidden
            className="absolute top-0 size-0 -translate-x-1/2 border-x-[6px] border-t-[9px] border-x-transparent border-t-foreground"
            style={{ left: `${wear * 100}%` }}
          />
        )}
        <div aria-hidden className="flex h-2.5 overflow-hidden rounded-full">
          {SKIN_EXTERIORS.map((item, i) => (
            <span
              key={item.code}
              className={cn(TONES[i], item.code !== exterior.code && 'opacity-35')}
              style={{ width: `${(item.max - item.min) * 100}%` }}
            />
          ))}
        </div>
      </div>
      <p className="text-xs text-muted-foreground" data-testid="wear-value">
        {wear === null
          ? t('range', {
              code: exterior.code,
              from: formatNumberInput(exterior.min, locale),
              to: formatNumberInput(exterior.max, locale),
            })
          : t('value', { value: formatNumberInput(wear, locale) })}{' '}
        {t('note')}
      </p>
    </section>
  );
}
