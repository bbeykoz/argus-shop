import { Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { PublicReview } from '../../lib/reviews';
import { ReportForm } from './report-form';
import { ReviewPhotos } from './review-photos';
import { Stars } from './stars';

/** Herkese açık yorum kartı: yıldız, metin (yazıldığı dilde), fotoğraflar, satıcının yanıtı. */
export async function ReviewItem({
  review,
  canReport,
  date,
  withTitle = true,
}: {
  readonly review: PublicReview;
  readonly canReport: boolean;
  readonly date: (value: string) => string;
  /** Satın alınan ürünün adı; ürünün kendi sayfasında yazılmaz. */
  readonly withTitle?: boolean;
}) {
  const t = await getTranslations('web.reviews');
  return (
    <Card className="flex flex-col gap-2 p-4" data-testid="review-item">
      <div className="flex flex-wrap items-center gap-2">
        <Stars rating={review.rating} label={t('starsLabel', { value: review.rating })} />
        <span className="text-sm font-medium">{review.author}</span>
        <span className="text-xs text-muted-foreground">
          {date(review.createdAt)}
          {review.edited ? ` · ${t('edited')}` : ''}
        </span>
      </div>
      {withTitle ? (
        <p className="text-xs text-muted-foreground">
          {t('purchased', { title: review.listingTitle })}
        </p>
      ) : null}
      {review.comment ? (
        <p
          lang={review.locale}
          className="whitespace-pre-line text-sm"
          data-testid="review-comment"
        >
          {review.comment}
        </p>
      ) : null}
      <ReviewPhotos photos={review.photos} label={t('photos.of', { author: review.author })} />
      {review.reply ? (
        <div
          className="rounded-md border-l-4 border-primary bg-muted p-3 text-sm"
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
  );
}
