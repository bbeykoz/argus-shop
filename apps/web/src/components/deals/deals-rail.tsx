import { buttonVariants } from '@argus/ui';
import type { Locale } from '@argus/types';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../i18n/navigation';
import type { DealsResult } from '../../lib/deals';
import { ScrollRail } from '../scroll-rail';
import { DealCard } from './deal-card';

/** Bundan az fırsat varken şerit çizilmez. */
const RAIL_MIN = 4;

/** Ana sayfadaki "Haftanın fırsatları" şeridi (ADR-0131). */
export async function DealsRail({
  deals,
  locale,
}: {
  readonly deals: DealsResult | null;
  readonly locale: Locale;
}) {
  if (!deals || deals.items.length < RAIL_MIN) return null;
  const t = await getTranslations('web.deals');
  return (
    <section
      aria-labelledby="deals"
      className="deals-band flex flex-col gap-4 rounded-3xl px-4 py-6 sm:px-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="deals" className="text-2xl font-extrabold tracking-tight sm:text-3xl">
            {t('title')}
          </h2>
          <p className="text-sm text-muted-foreground">{t('railNote')}</p>
        </div>
        <Link
          href="/deals"
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
          data-testid="home-deals-all"
        >
          {t('allCount', { count: deals.total })}
        </Link>
      </div>
      <ScrollRail className="snap-mandatory gap-3 pb-3 pt-2" testId="home-deals">
        {deals.items.map((card) => (
          <li key={card.id} className="flex w-44 shrink-0 snap-start sm:w-56">
            <DealCard card={card} locale={locale} />
          </li>
        ))}
      </ScrollRail>
    </section>
  );
}
