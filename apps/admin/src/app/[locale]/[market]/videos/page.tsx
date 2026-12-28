import { Alert, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { VideoReview } from '../../../../components/moderation/video-review';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { marketSegment } from '../../../../lib/staff';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';
import { loadVideoQueue } from '../../../../server/moderation';

/** Video onayı (MODERATOR, rakip 3b): ilan kuyruğundan ayrıdır, en eski video önce. */
export default async function VideoQueuePage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/videos'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'MODERATOR');
  if (!access.ok) return <NoAccess />;
  const asked = Number((await searchParams).page);
  const page = Number.isInteger(asked) && asked > 0 ? asked : 0;
  const t = await getTranslations('admin.videos');
  const tStatus = await getTranslations('listing.status');
  const format = await formatters(access.market);
  const result = await loadVideoQueue(access.market, page);
  const base = `/${marketSegment(access.market)}`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <p className="text-muted-foreground">{t('body')}</p>
      </div>
      {!result.ok ? (
        <Alert tone="danger">{result.error.message}</Alert>
      ) : result.data.items.length === 0 ? (
        <Card>
          <p className="text-muted-foreground" data-testid="video-queue-empty">
            {t('empty')}
          </p>
        </Card>
      ) : (
        <ul className="grid gap-4 xl:grid-cols-2" data-testid="video-queue">
          {result.data.items.map((item) => (
            <li key={item.video.id}>
              <Card className="flex h-full flex-col gap-4" data-testid="video-queue-item">
                <div>
                  <Link
                    href={`${base}/moderation/${item.listing.id}`}
                    className="font-semibold text-primary hover:underline"
                  >
                    {item.listing.title}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {[
                      tStatus(item.listing.status),
                      t('updatedAt', { date: format.dateTime(item.updatedAt) }),
                    ].join(' · ')}
                  </p>
                </div>
                <VideoReview segment={segment} video={item.video} />
              </Card>
            </li>
          ))}
        </ul>
      )}
      {result.ok && result.data.hasMore ? (
        <Link
          href={`${base}/videos?page=${page + 1}`}
          className="self-start text-sm font-medium text-primary hover:underline"
        >
          {t('next')}
        </Link>
      ) : null}
    </div>
  );
}
