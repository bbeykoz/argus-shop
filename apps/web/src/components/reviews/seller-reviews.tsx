import { buttonVariants, Card, cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../i18n/navigation';
import { RATINGS, sharePercent, type SellerReviewPage } from '../../lib/reviews';
import { ReportForm } from './report-form';
import { Stars } from './stars';

/** Bölümün bağlandığı sayfa: satıcı profili veya mağaza sayfası. */
export type ReviewsTarget =
  | { readonly pathname: '/user/[id]'; readonly params: { readonly id: string } }
  | { readonly pathname: '/store/[slug]'; readonly params: { readonly slug: string } };

/**
 * Satıcının puan ve yorumları (Faz 8i, ADR-0061, SSR): ortalama, yıldız dağılımı (süzgeç
 * bağlantıları), yorumlar ve satıcı yanıtları, imleçle sonraki sayfa. Oturum açmış ziyaretçi
 * şikâyet edebilir. Yorum yazıldığı dilde gösterilir (`lang`).
 */
export async function SellerReviews({
  page,
  target,
  baseQuery = {},
  rating,
  minCount,
  canReport,
  date,
}: {
  readonly page: SellerReviewPage;
  readonly target: ReviewsTarget;
  /** Her bağlantıda kalan sorgu (ör. mağaza sayfasının sekmesi). */
  readonly baseQuery?: Readonly<Record<string, string>>;
  readonly rating: number | undefined;
  /** Ortalamanın gösterildiği en az yorum sayısı (satıcının marketinin kuralı). */
  readonly minCount: number;
  readonly canReport: boolean;
  readonly date: (value: string) => string;
}) {
  const t = await getTranslations('web.reviews');
  const { stats, items, nextCursor } = page;
  const href = (query: Record<string, string>) =>
    ({ ...target, query: { ...baseQuery, ...query }, hash: 'reviews' }) as Parameters<
      typeof Link
    >[0]['href'];
  const filters = [undefined, ...[...RATINGS].reverse()] as const;

  return (
    <section aria-labelledby="reviews" className="flex flex-col gap-3" data-testid="seller-reviews">
      <h2 id="reviews" className="text-xl font-bold">
        {t('title', { count: stats.count })}
      </h2>
      <Card className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex flex-col items-center gap-1 sm:w-40" data-testid="reviews-summary">
          {stats.average === null ? (
            <p className="text-center text-sm text-muted-foreground">
              {t('notEnough', { min: minCount })}
            </p>
          ) : (
            <>
              <p className="text-4xl font-bold" data-testid="reviews-average">
                {t('average', { value: stats.average })}
              </p>
              <Stars rating={stats.average} label={t('starsLabel', { value: stats.average })} />
            </>
          )}
          <p className="text-xs text-muted-foreground">{t('count', { count: stats.count })}</p>
        </div>
        <ul className="flex flex-1 flex-col gap-1" aria-label={t('distribution')}>
          {[...RATINGS].reverse().map((star) => {
            const count = stats.distribution[star - 1] ?? 0;
            const percent = sharePercent(count, stats.count);
            return (
              <li key={star}>
                <Link
                  href={href({ rating: String(star) })}
                  className="grid grid-cols-[3rem_1fr_2.5rem] items-center gap-2 rounded text-sm hover:bg-muted"
                  data-testid={`reviews-bar-${star}`}
                  aria-label={t('barLabel', { star, count, percent })}
                >
                  <span aria-hidden>{t('starShort', { star })}</span>
                  <span aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
                    <span
                      className="block h-full rounded-full bg-warning"
                      style={{ width: `${percent}%` }}
                    />
                  </span>
                  <span aria-hidden className="text-right text-xs text-muted-foreground">
                    {count}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </Card>

      <nav aria-label={t('filter')} className="flex flex-wrap gap-2">
        {filters.map((star) => {
          const active = star === rating;
          return (
            <Link
              key={star ?? 'all'}
              href={href(star ? { rating: String(star) } : {})}
              aria-current={active ? 'true' : undefined}
              className={buttonVariants({
                variant: active ? 'default' : 'outline',
                size: 'sm',
              })}
              data-testid={`reviews-filter-${star ?? 'all'}`}
            >
              {star ? t('starShort', { star }) : t('all')}
            </Link>
          );
        })}
      </nav>

      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="reviews-empty">
          {rating ? t('emptyFiltered') : t('empty')}
        </p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="reviews-list">
          {items.map((review) => (
            <li key={review.id}>
              <Card className="flex flex-col gap-2 p-4" data-testid="review-item">
                <div className="flex flex-wrap items-center gap-2">
                  <Stars rating={review.rating} label={t('starsLabel', { value: review.rating })} />
                  <span className="text-sm font-medium">{review.author}</span>
                  <span className="text-xs text-muted-foreground">
                    {date(review.createdAt)}
                    {review.edited ? ` · ${t('edited')}` : ''}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t('purchased', { title: review.listingTitle })}
                </p>
                {review.comment ? (
                  <p
                    lang={review.locale}
                    className="whitespace-pre-line text-sm"
                    data-testid="review-comment"
                  >
                    {review.comment}
                  </p>
                ) : null}
                {review.reply ? (
                  <div
                    className={cn('rounded-md border-l-4 border-primary bg-muted p-3 text-sm')}
                    data-testid="review-reply"
                  >
                    <p className="text-xs font-semibold">
                      {t('sellerReply')}
                      {review.repliedAt ? ` · ${date(review.repliedAt)}` : ''}
                    </p>
                    <p className="whitespace-pre-line">{review.reply}</p>
                  </div>
                ) : null}
                {canReport ? <ReportForm subjectId={review.id} /> : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
      {nextCursor ? (
        <Link
          href={href({ ...(rating ? { rating: String(rating) } : {}), reviews: nextCursor })}
          className={buttonVariants({ variant: 'outline', className: 'self-center' })}
          data-testid="reviews-more"
        >
          {t('more')}
        </Link>
      ) : null}
    </section>
  );
}
