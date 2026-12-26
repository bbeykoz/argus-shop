import { getLocale, getTranslations } from 'next-intl/server';
import type { Locale } from '@argus/types';
import type { ListingCard as ListingCardData } from '../../lib/listing-api';
import { api } from '../../server/api';
import { GameCard } from '../games/game-card';
import { CardGrid } from '../listing/listing-card';

/**
 * Bölüm vitrini (Faz 8g): dijital bölümde yalnızca bu kategori ağacının vitrin ilanları. Üstünde
 * ve altında kare reklam alanları durur. Vitrin boşsa hiç çizilmez.
 */
export async function DigitalShowcase({ categoryId }: { readonly categoryId: string }) {
  const result = await api<{ items: readonly ListingCardData[] }>(
    `/v1/search/showcase?category=${encodeURIComponent(categoryId)}`,
    { auth: false },
  );
  if (!result.ok || result.data.items.length === 0) return null;
  const t = await getTranslations('web.home');
  const locale = (await getLocale()) as Locale;
  return (
    <section aria-labelledby="section-showcase" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 id="section-showcase" className="text-xl font-bold">
          {t('showcaseTitle')}
        </h2>
        <p className="text-xs text-muted-foreground">{t('showcaseNote')}</p>
      </div>
      <CardGrid testId="section-showcase">
        {result.data.items.map((card) => (
          <li key={card.id}>
            <GameCard card={card} locale={locale} promoted="showcase" />
          </li>
        ))}
      </CardGrid>
    </section>
  );
}
