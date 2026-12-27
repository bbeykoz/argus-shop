import { getTranslations } from 'next-intl/server';
import { deliveryParts } from '../../lib/game-page';
import type { DeliveryTime } from '../../lib/listing-api';
import { Glyph } from '../world/glyph';

/**
 * Teslim süresi (giydirme e2, ADR-0107): kodlu ilanda "Anında teslim", yeterli gerçek teslim
 * varsa ortancası. İkisi de yoksa hiçbir şey yazılmaz.
 */
export async function DeliveryBadge({ time }: { readonly time: DeliveryTime }) {
  const t = await getTranslations('web.games.delivery');
  if (!time.instant && time.medianSeconds === null) return null;
  return (
    <p
      className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs"
      data-testid="delivery-time"
    >
      {time.instant ? (
        <span className="inline-flex items-center gap-1 font-bold text-trust">
          <Glyph name="bolt" className="game-bolt size-3.5" strokeWidth={2.25} />
          {t('instant')}
        </span>
      ) : null}
      {time.medianSeconds === null ? null : (
        <span className="text-muted-foreground" data-testid="delivery-median">
          {t('median', { time: t('time', deliveryParts(time.medianSeconds)) })}
        </span>
      )}
    </p>
  );
}
