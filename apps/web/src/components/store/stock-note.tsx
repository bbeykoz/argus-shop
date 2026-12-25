import { cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';

/** İlan sayfasında azalan veya biten mağaza stoğu (giydirme d3). */
export async function StockNote({ left }: { readonly left: number }) {
  const t = await getTranslations('web.storefront.stock');
  return (
    <p
      className={cn(
        'w-fit rounded-lg px-2.5 py-1 text-sm font-bold',
        left === 0 ? 'bg-muted text-muted-foreground' : 'bg-warning text-warning-foreground',
      )}
      data-testid="listing-stock"
      data-left={left}
    >
      {left === 0 ? t('soldOut') : t('left', { count: left })}
    </p>
  );
}
