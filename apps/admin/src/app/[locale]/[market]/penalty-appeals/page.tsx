import { Alert, Badge, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { pageOf } from '../../../../lib/penalties';
import { marketSegment } from '../../../../lib/staff';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';
import { loadAppealQueue } from '../../../../server/penalties';

/** Bekleyen yaptırım itirazları (MODERATOR, DSA md. 20): en eski önce. */
export default async function AppealQueuePage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/penalty-appeals'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'MODERATOR');
  if (!access.ok) return <NoAccess />;
  const page = pageOf((await searchParams).page);
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadAppealQueue(access.market, page);
  const base = `/${marketSegment(access.market)}/penalty-appeals`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('admin.appeals.title')}</h1>
        <p className="text-muted-foreground">{t('admin.appeals.body')}</p>
      </div>
      {!result.ok ? (
        <Alert tone="danger">{result.error.message}</Alert>
      ) : result.data.items.length === 0 ? (
        <Card>
          <p className="text-muted-foreground">{t('admin.appeals.empty')}</p>
        </Card>
      ) : (
        <>
          <ul className="flex flex-col gap-3" data-testid="appeal-queue">
            {result.data.items.map((item) => (
              <li key={item.id}>
                <Card className="flex flex-wrap items-center gap-2 p-4">
                  <Badge tone="primary">{t(`penalties.levels.${item.level}`)}</Badge>
                  {item.automated ? (
                    <Badge tone="neutral">{t('admin.penalties.automated')}</Badge>
                  ) : null}
                  <Link
                    href={`${base}/${item.id}`}
                    className="font-semibold text-primary hover:underline"
                  >
                    {t(`penalties.reasons.${item.reason}`)}
                  </Link>
                  <span className="text-sm text-muted-foreground">
                    {t('admin.appeals.received', { at: format.dateTime(item.createdAt) })}
                  </span>
                </Card>
              </li>
            ))}
          </ul>
          {result.data.hasMore ? (
            <Link
              href={`${base}?page=${page + 1}`}
              className="text-sm text-primary hover:underline"
            >
              {t('admin.appeals.next')}
            </Link>
          ) : null}
        </>
      )}
    </div>
  );
}
