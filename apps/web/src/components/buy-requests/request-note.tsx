import { formatMoney } from '@argus/i18n/client';
import type { Locale } from '@argus/types';
import { useTranslations } from 'next-intl';
import { Link } from '../../i18n/navigation';
import { requestLook, type BuyRequestCardData } from '../../lib/buy-requests';
import { NotePaper } from './note-paper';

/** Kartta gösterilen bölüm; önizlemede kimlik yoktur ve kart bağlantı olmaz. */
export type RequestNoteCard = Pick<
  BuyRequestCardData,
  'title' | 'locale' | 'category' | 'place' | 'budget' | 'offerCount'
> & { readonly id?: string };

/** Alım ilanı kartı: listede, ana sayfada ve yazarken önizlemede aynı kâğıt. */
export function RequestNote({
  card,
  left,
  locale,
}: {
  readonly card: RequestNoteCard;
  /** Kalan gün (`daysLeft`); saat kartta okunmaz ki sunucu ve istemci aynı çizsin. */
  readonly left: number;
  readonly locale: Locale;
}) {
  const t = useTranslations('web.buyRequests');
  const leaf = card.category?.at(-1);
  return (
    <NotePaper look={requestLook(card)} offerCount={card.offerCount} className="want-card">
      <div className="flex items-start justify-between gap-2">
        <span className="want-stamp">{t('badge')}</span>
        {leaf ? (
          <span className="want-soft min-w-0 truncate pt-0.5 text-xs">{leaf.name}</span>
        ) : null}
      </div>
      <h3
        lang={card.locale}
        className="line-clamp-3 text-pretty text-lg font-extrabold leading-tight [overflow-wrap:anywhere]"
      >
        {card.id ? (
          <Link
            href={{ pathname: '/wanted/[id]', params: { id: card.id } }}
            prefetch={false}
            className="after:absolute after:inset-0 focus-visible:outline-none"
            data-testid="wanted-card"
          >
            {card.title}
          </Link>
        ) : (
          card.title
        )}
      </h3>
      <p className="mt-auto flex flex-col pt-3">
        <span className="want-soft text-xs">{t('budget')}</span>
        <span className="text-xl font-black tabular-nums leading-tight" data-testid="wanted-budget">
          {card.budget ? formatMoney(card.budget, locale, { trimZeros: true }) : t('openBudget')}
        </span>
      </p>
      <p className="want-soft truncate text-xs">
        {card.place.length > 0 ? card.place.join(', ') : t('anywhere')}
      </p>
      <p className="want-soft flex flex-wrap justify-between gap-x-3 text-xs font-semibold">
        <span>{t('offers', { count: card.offerCount })}</span>
        <span>{t('daysLeft', { days: left })}</span>
      </p>
    </NotePaper>
  );
}
