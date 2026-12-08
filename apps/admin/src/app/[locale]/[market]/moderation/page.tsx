import { Alert, Card, cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { FlagBadges } from '../../../../components/moderation/flag-badges';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { flaggedFilter } from '../../../../lib/moderation';
import { marketSegment } from '../../../../lib/staff';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';
import { loadReviewQueue } from '../../../../server/moderation';

const FILTERS = [
  { key: 'all', value: undefined },
  { key: 'flagged', value: 'true' },
  { key: 'clean', value: 'false' },
] as const;

function filterClass(active: boolean) {
  return cn(
    'rounded-md px-3 py-1.5 text-sm font-medium',
    active ? 'bg-primary text-primary-foreground' : 'border border-border hover:bg-muted',
  );
}

/** İnceleme kuyruğu (MODERATOR): işaretli ilanlar önce, en eski değişiklik önce. */
export default async function ModerationQueuePage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/moderation'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'MODERATOR');
  if (!access.ok) return <NoAccess />;
  const query = await searchParams;
  const flagged = flaggedFilter(query.flagged);
  const cursor = typeof query.cursor === 'string' ? query.cursor : undefined;
  const t = await getTranslations('admin.moderation');
  const tStatus = await getTranslations('listing.status');
  const format = await formatters(access.market);
  const result = await loadReviewQueue(access.market, { flagged, cursor });
  const base = `/${marketSegment(access.market)}/moderation`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <p className="text-muted-foreground">{t('body')}</p>
      </div>
      <nav aria-label={t('filterLabel')} className="flex gap-2">
        {FILTERS.map((filter) => (
          <Link
            key={filter.key}
            href={filter.value ? `${base}?flagged=${filter.value}` : base}
            aria-current={flagged === filter.value ? 'page' : undefined}
            className={filterClass(flagged === filter.value)}
          >
            {t(`filters.${filter.key}`)}
          </Link>
        ))}
      </nav>
      {!result.ok ? (
        <Alert tone="danger">{result.error.message}</Alert>
      ) : result.data.items.length === 0 ? (
        <Card>
          <p className="text-muted-foreground" data-testid="queue-empty">
            {t('empty')}
          </p>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="review-queue">
          {result.data.items.map((item) => (
            <li key={item.id}>
              <Card className="flex gap-4 p-4" data-testid="queue-item">
                {item.cover ? (
                  // eslint-disable-next-line @next/next/no-img-element -- depodan küçük görsel
                  <img
                    src={item.cover}
                    alt=""
                    className="size-20 shrink-0 rounded-md object-cover"
                  />
                ) : (
                  <div className="size-20 shrink-0 rounded-md bg-muted" />
                )}
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <Link
                    href={`${base}/${item.id}`}
                    className="truncate font-semibold text-primary hover:underline"
                  >
                    {item.title}
                  </Link>
                  <p className="text-sm text-muted-foreground">
                    {[item.category.name, format.money(item.price), tStatus(item.status)]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t('updatedAt', { date: format.dateTime(item.updatedAt) })}
                  </p>
                  {item.flags.length > 0 ? <FlagBadges flags={item.flags} /> : null}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {result.ok && result.data.nextCursor ? (
        <Link
          href={`${base}?${new URLSearchParams({
            ...(flagged ? { flagged } : {}),
            cursor: result.data.nextCursor,
          }).toString()}`}
          className="self-start text-sm font-medium text-primary hover:underline"
        >
          {t('next')}
        </Link>
      ) : null}
    </div>
  );
}
