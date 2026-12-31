import type { Locale } from '@argus/types';
import { buttonVariants } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../i18n/navigation';
import { daysLeft, type BuyRequestPage } from '../../lib/buy-requests';
import { ScrollRail } from '../scroll-rail';
import { RequestNote } from './request-note';

/** Bundan az alım ilanı varken şerit çizilmez. */
const RAIL_MIN = 4;
const RAIL_MAX = 12;

/** Ana sayfadaki "Alıcılar bunları arıyor" panosu (ADR-0134). */
export async function RequestsRail({
  page,
  locale,
}: {
  readonly page: BuyRequestPage | null;
  readonly locale: Locale;
}) {
  if (!page || page.items.length < RAIL_MIN) return null;
  const t = await getTranslations('web.buyRequests');
  const now = Date.now();
  return (
    <section
      aria-labelledby="wanted"
      className="want-board flex flex-col gap-4 rounded-3xl px-4 py-6 text-white sm:px-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="wanted" className="text-2xl font-extrabold tracking-tight sm:text-3xl">
            {t('railTitle')}
          </h2>
          <p className="text-sm">{t('railNote')}</p>
        </div>
        <Link href="/wanted" className="want-board-link" data-testid="home-wanted-all">
          {t('railAll')}
        </Link>
      </div>
      <ScrollRail className="snap-mandatory gap-4 pb-4 pt-3" testId="home-wanted">
        {page.items.slice(0, RAIL_MAX).map((card) => (
          <li key={card.id} className="flex w-52 shrink-0 snap-start sm:w-60">
            <RequestNote card={card} left={daysLeft(card.expiresAt, now)} locale={locale} />
          </li>
        ))}
      </ScrollRail>
    </section>
  );
}

/** Sonuç çıkmayan aramada alım ilanına yönlendirme. */
export async function RequestTeaser({ categoryId }: { readonly categoryId?: string | undefined }) {
  const t = await getTranslations('web.buyRequests');
  return (
    <aside
      className="want-board mx-auto mt-6 flex max-w-xl flex-col items-center gap-3 rounded-2xl px-6 py-6 text-white"
      data-testid="wanted-teaser"
    >
      <h2 className="text-lg font-bold">{t('search.title')}</h2>
      <p className="text-sm">{t('search.text')}</p>
      <Link
        href={{
          pathname: '/wanted/new',
          ...(categoryId ? { query: { category: categoryId } } : {}),
        }}
        rel="nofollow"
        className={buttonVariants()}
      >
        {t('create')}
      </Link>
    </aside>
  );
}
