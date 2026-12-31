import { buttonVariants } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../i18n/navigation';
import type { SellerReviewPage } from '../../lib/reviews';
import { ReviewItem } from './review-item';
import { ReviewPhotos } from './review-photos';
import type { ReviewsTarget } from './seller-reviews';
import { Stars } from './stars';

/** Ürün sayfasında gösterilen yorum; hepsi satıcının değerlendirmelerinde. */
const SHOWN = 4;

/**
 * Ürünü alanların yorumları (ADR-0137): ürünün puanı, alıcı fotoğrafları ve son yorumlar. Yorumu
 * olmayan üründe bölüm çizilmez.
 */
export async function ProductReviews({
  page,
  target,
  baseQuery = {},
  canReport,
  date,
}: {
  readonly page: SellerReviewPage;
  /** Satıcının bütün yorumlarının sayfası. */
  readonly target: ReviewsTarget;
  readonly baseQuery?: Readonly<Record<string, string>>;
  readonly canReport: boolean;
  readonly date: (value: string) => string;
}) {
  const { product, items, gallery } = page;
  if (!product || product.count === 0 || product.average === null) return null;
  const t = await getTranslations('web.reviews');
  const all = { ...target, query: baseQuery, hash: 'reviews' } as Parameters<
    typeof Link
  >[0]['href'];
  return (
    <section
      id="product-reviews"
      aria-labelledby="product-reviews-title"
      className="flex scroll-mt-24 flex-col gap-4 print:hidden"
      data-testid="product-reviews"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 id="product-reviews-title" className="text-xl font-bold">
          {t('product.title')}
        </h2>
        <p className="flex items-center gap-2">
          <span className="text-2xl font-extrabold tabular-nums" data-testid="product-rating">
            {t('average', { value: product.average })}
          </span>
          <Stars rating={product.average} label={t('starsLabel', { value: product.average })} />
          <span className="text-sm text-muted-foreground">
            {t('count', { count: product.count })}
          </span>
        </p>
      </div>
      {gallery.length > 0 ? (
        <ReviewPhotos
          photos={gallery}
          label={t('photos.gallery')}
          size="lg"
          testId="product-review-gallery"
        />
      ) : null}
      <ul className="flex flex-col gap-3">
        {items.slice(0, SHOWN).map((review) => (
          <li key={review.id}>
            <ReviewItem review={review} canReport={canReport} date={date} withTitle={false} />
          </li>
        ))}
      </ul>
      <Link
        href={all}
        className={buttonVariants({ variant: 'outline', className: 'self-start' })}
        data-testid="product-reviews-all"
      >
        {t('product.all')}
      </Link>
    </section>
  );
}
