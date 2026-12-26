import { deliveryParts } from '@argus/i18n';
import { getFormatter, getNow, getTranslations } from 'next-intl/server';
import type { RecentDelivery } from '../../lib/game-page';
import { Glyph } from '../world/glyph';

/** Bandın bir turundaki en az satır: az teslimatta da boşluk kalmaz. */
const MIN_ROW = 10;
/** Satır başına kayma süresi (saniye). */
const SECONDS_PER_ITEM = 5;
const NARROW = 'narrow';

/**
 * "Son teslimatlar" bandı (giydirme e2, ADR-0107): gerçek siparişlerden oyun, tür ve teslim
 * süresi; kişi ve ilan bilgisi yoktur. Teslimat azsa API boş döner ve bant çizilmez. Kayma CSS
 * iledir: fareyle, "Durdur" ile ve "hareketi azalt" tercihinde durur.
 */
export async function DeliveryTicker({ items }: { readonly items: readonly RecentDelivery[] }) {
  if (items.length === 0) return null;
  const [t, tDelivery, format, now] = await Promise.all([
    getTranslations('web.games.ticker'),
    getTranslations('web.games.delivery'),
    getFormatter(),
    getNow(),
  ]);
  const row = Array.from(
    { length: Math.max(MIN_ROW, items.length) },
    (_, index) => items[index % items.length]!,
  );
  const half = (copy: boolean) => (
    <ul className="game-ticker-row" aria-hidden={copy || undefined}>
      {row.map((item, index) => (
        <li
          key={`${index}:${item.deliveredAt}`}
          aria-hidden={index >= items.length || undefined}
          className="flex items-center gap-2 whitespace-nowrap text-sm"
          data-testid={!copy && index < items.length ? 'delivery-item' : undefined}
        >
          <Glyph name="bolt" className="size-4 shrink-0 text-trust" strokeWidth={2.25} />
          <span>
            <strong>{[item.game, item.category].filter(Boolean).join(' ')}</strong>
            {', '}
            {t('delivered', { time: tDelivery('time', deliveryParts(item.seconds)) })}
          </span>
          <time dateTime={item.deliveredAt} className="text-xs text-muted-foreground">
            {format.relativeTime(new Date(item.deliveredAt), { now, style: NARROW })}
          </time>
        </li>
      ))}
    </ul>
  );
  return (
    <section className="game-ticker" aria-label={t('title')} data-testid="delivery-ticker">
      <h2 className="flex shrink-0 items-center gap-2 text-sm font-bold">
        <span aria-hidden className="game-live" />
        {t('title')}
      </h2>
      <div className="game-ticker-window">
        <div
          className="game-ticker-track"
          style={{ animationDuration: `${row.length * SECONDS_PER_ITEM}s` }}
        >
          {half(false)}
          {half(true)}
        </div>
      </div>
      <label className="game-ticker-pause">
        <input type="checkbox" className="sr-only" />
        {t('pause')}
      </label>
    </section>
  );
}
