import { formatMoney } from '@argus/i18n';
import { listingSlugParam, type Locale } from '@argus/types';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../i18n/navigation';
import { fillShowcase } from '../../lib/category-landing';
import type { ListingCard } from '../../lib/listing-api';
import { api } from '../../server/api';

/**
 * Kök kategorinin vitrini (giydirme b3, sahibinden düzeni): sık ızgarada küçük kapaklar. Ücretli
 * vitrin ve yeni ilanlar ayrı başlıktadır; ücretli olmayan ilan vitrin diye gösterilmez.
 */
export async function CategoryShowcase({
  categoryId,
  name,
  size,
  locale,
}: {
  readonly categoryId: string;
  readonly name: string;
  readonly size: number;
  readonly locale: Locale;
}) {
  const category = encodeURIComponent(categoryId);
  const cards = async (path: string) => {
    const result = await api<{ items: readonly ListingCard[] }>(path, { auth: false });
    return result.ok ? result.data.items : [];
  };
  const [promoted, latest] = await Promise.all([
    cards(`/v1/search/showcase?category=${category}&size=${size}`),
    // Vitrindekiler bu listede de olabilir; yer dolsun diye iki katı istenir.
    cards(`/v1/search?category=${category}&photos=true&sort=newest&size=${size * 2}`),
  ]);
  const { paid, fresh } = fillShowcase(promoted, latest, size);
  if (paid.length + fresh.length === 0) return null;
  const t = await getTranslations('web.search.finder');
  return (
    <div className="flex flex-col gap-6" data-testid="category-showcase">
      {paid.length > 0 ? (
        <TileSection
          id="category-paid"
          title={t('showcase', { name })}
          note={t('showcaseNote')}
          cards={paid}
          locale={locale}
        />
      ) : null}
      {fresh.length > 0 ? (
        <TileSection
          id="category-fresh"
          title={t('fresh', { name })}
          cards={fresh}
          locale={locale}
        />
      ) : null}
    </div>
  );
}

function TileSection({
  id,
  title,
  note,
  cards,
  locale,
}: {
  readonly id: string;
  readonly title: string;
  readonly note?: string;
  readonly cards: readonly ListingCard[];
  readonly locale: Locale;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 id={id} className="text-xl font-bold">
          {title}
        </h2>
        {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
      </div>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
        {cards.map((card) => (
          <li key={card.id}>
            <Link
              href={{
                pathname: '/listing/[slug]',
                params: { slug: listingSlugParam(card.slug, card.id) },
              }}
              className="group flex h-full flex-col overflow-hidden rounded-lg border border-border bg-card transition duration-200 hover:-translate-y-0.5 hover:border-primary hover:shadow-lg hover:shadow-black/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transform-none motion-reduce:transition-none"
            >
              {card.cover ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={card.cover}
                  alt=""
                  width={320}
                  height={240}
                  loading="lazy"
                  className="aspect-[4/3] w-full bg-muted object-cover"
                />
              ) : (
                <span aria-hidden className="aspect-[4/3] w-full bg-muted" />
              )}
              <span className="flex flex-1 flex-col gap-0.5 p-2">
                <span className="line-clamp-2 text-xs leading-snug">{card.title}</span>
                {card.price ? (
                  <span className="mt-auto text-xs font-bold tabular-nums text-accent">
                    {formatMoney(card.price, locale)}
                  </span>
                ) : null}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
