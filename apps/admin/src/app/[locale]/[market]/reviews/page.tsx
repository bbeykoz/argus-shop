import { Alert, Badge, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { ActionButton } from '../../../../components/action-button';
import { ReasonAction } from '../../../../components/reason-action';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { decisionsFor } from '../../../../lib/reviews';
import { marketSegment } from '../../../../lib/staff';
import { decideReviewAction, hideReviewAction } from '../../../../server/actions/reviews';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';
import { loadRatingQueue } from '../../../../server/reviews';

function pageNumber(value: unknown): number {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
}

/**
 * Yorum kuyruğu (MODERATOR, Faz 8i, ADR-0061): tarayıcının onaya bıraktığı ve şikâyet edilen
 * yorumlar, en eskisi önce. Karar satırda verilir: yayınla, gizle, satıcı yanıtını veya
 * fotoğrafları kaldır.
 */
export default async function ReviewsQueuePage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/reviews'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'MODERATOR');
  if (!access.ok) return <NoAccess />;
  const page = pageNumber((await searchParams).page);
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadRatingQueue(access.market, page);
  const base = `/${marketSegment(access.market)}/reviews`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('admin.reviews.title')}</h1>
        <p className="text-muted-foreground">{t('admin.reviews.body')}</p>
      </div>
      {!result.ok ? (
        <Alert tone="danger">{result.error.message}</Alert>
      ) : result.data.items.length === 0 ? (
        <Card>
          <p className="text-muted-foreground" data-testid="review-queue-empty">
            {t('admin.reviews.empty')}
          </p>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="review-queue">
          {result.data.items.map((item) => (
            <li key={item.id}>
              <Card className="flex flex-col gap-3 p-4" data-testid="review-queue-item">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={item.status === 'PENDING' ? 'accent' : 'neutral'}>
                    {t(`admin.reviews.status.${item.status}`)}
                  </Badge>
                  <span className="font-semibold" data-testid="review-queue-rating">
                    {t('admin.reviews.rating', { rating: item.rating })}
                  </span>
                  <span className="truncate text-sm text-muted-foreground">
                    {item.listingTitle}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">
                  {[
                    t('admin.reviews.buyer', { name: item.buyer.name ?? '—' }),
                    t('admin.reviews.seller', { name: item.seller.name ?? '—' }),
                    format.dateTime(item.createdAt),
                  ].join(' · ')}
                </p>
                {item.comment ? (
                  <p lang={item.locale} className="whitespace-pre-line text-sm">
                    {item.comment}
                  </p>
                ) : (
                  <p className="text-sm text-muted-foreground">{t('admin.reviews.noComment')}</p>
                )}
                {item.photos.length > 0 ? (
                  <ul className="flex flex-wrap gap-2" data-testid="review-queue-photos">
                    {item.photos.map((photo, index) => (
                      <li key={photo.id}>
                        <a href={photo.full} target="_blank" rel="noreferrer">
                          {/* eslint-disable-next-line @next/next/no-img-element -- depodan görsel */}
                          <img
                            src={photo.thumb}
                            alt={t('admin.reviews.photo', { position: index + 1 })}
                            className="size-24 rounded-md border border-border object-cover"
                          />
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {item.reply ? (
                  <div className="rounded-md border-l-4 border-primary bg-muted p-3 text-sm">
                    <p className="text-xs font-semibold">{t('admin.reviews.reply')}</p>
                    <p className="whitespace-pre-line">{item.reply}</p>
                  </div>
                ) : null}
                {item.flags.length > 0 ? (
                  <p className="text-sm" data-testid="review-queue-flags">
                    {t('admin.reviews.flags', {
                      reasons: item.flags
                        .map((reason) =>
                          t(`moderation.reasons.${reason}` as 'moderation.reasons.OTHER'),
                        )
                        .join(', '),
                    })}
                  </p>
                ) : null}
                {item.reports.length > 0 ? (
                  <div className="flex flex-col gap-1" data-testid="review-queue-reports">
                    <p className="text-sm font-medium">
                      {t('admin.reviews.reports', { count: item.reports.length })}
                    </p>
                    <ul className="flex flex-col gap-1 text-sm">
                      {item.reports.map((report, index) => (
                        <li key={index}>
                          {t(
                            `review.reportReasons.${report.reason}` as 'review.reportReasons.OTHER',
                          )}
                          {report.note ? ` — ${report.note}` : ''}
                          <span className="text-muted-foreground">
                            {' '}
                            · {format.dateTime(report.createdAt)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-3">
                  {decisionsFor(item).map((decision) =>
                    decision === 'HIDE' ? (
                      <ReasonAction
                        key={decision}
                        action={hideReviewAction.bind(null, segment, item.id)}
                        label={t('admin.reviews.decision.HIDE')}
                        variant="danger"
                        field="note"
                        fieldLabel={t('admin.reviews.hideNote')}
                        fieldHint={t('admin.reviews.hideNoteHint')}
                        testId="review-decide-HIDE"
                      />
                    ) : (
                      <ActionButton
                        key={decision}
                        action={decideReviewAction.bind(null, segment, item.id, decision)}
                        label={t(`admin.reviews.decision.${decision}`)}
                        variant={decision === 'PUBLISH' ? 'outline' : 'danger'}
                        size="sm"
                        testId={`review-decide-${decision}`}
                      />
                    ),
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-4 text-sm font-medium">
        {page > 0 ? (
          <Link href={`${base}?page=${page - 1}`} className="text-primary hover:underline">
            {t('admin.reports.previous')}
          </Link>
        ) : null}
        {result.ok && result.data.nextPage !== null ? (
          <Link
            href={`${base}?page=${result.data.nextPage}`}
            className="text-primary hover:underline"
          >
            {t('admin.reports.next')}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
