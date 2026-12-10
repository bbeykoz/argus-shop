import { Alert, Badge, Card, cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { ARBITRATION_VIEWS, arbitrationView } from '../../../../lib/disputes';
import { marketSegment } from '../../../../lib/staff';
import { loadArbitrationQueue } from '../../../../server/disputes';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';

/**
 * Hakem kuyruğu (ARBITER, ADR-0046): "Bekleyenler" sahipsiz uyuşmazlıklar (en eski önce),
 * "Üstlendiklerim" hakemin süren işleri, "İtiraz süresinde" uygulanmayı bekleyen kararlar.
 */
export default async function ArbitrationQueuePage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/disputes'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'ARBITER');
  if (!access.ok) return <NoAccess />;
  const view = arbitrationView((await searchParams).view);
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadArbitrationQueue(access.market, view);
  const base = `/${marketSegment(access.market)}/disputes`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('admin.disputes.title')}</h1>
        <p className="text-muted-foreground">{t('admin.disputes.body')}</p>
      </div>
      <nav className="flex gap-1" aria-label={t('admin.disputes.views.label')}>
        {ARBITRATION_VIEWS.map((item) => (
          <Link
            key={item}
            href={`${base}?view=${item}`}
            aria-current={item === view ? 'page' : undefined}
            className={cn(
              'rounded-md px-3 py-1.5 text-sm font-medium',
              item === view ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
            )}
          >
            {t(`admin.disputes.views.${item}`)}
          </Link>
        ))}
      </nav>
      {!result.ok ? (
        <Alert tone="danger">{result.error.message}</Alert>
      ) : result.data.items.length === 0 ? (
        <Card>
          <p className="text-muted-foreground">{t(`admin.disputes.empty.${view}`)}</p>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="dispute-queue">
          {result.data.items.map((item) => (
            <li key={item.id}>
              <Card className="flex flex-col gap-2 p-4" data-testid="dispute-item">
                <div className="flex flex-wrap items-center gap-2">
                  {item.escalation ? (
                    <Badge tone="accent">{t(`admin.disputes.escalation.${item.escalation}`)}</Badge>
                  ) : null}
                  {item.appealed ? (
                    <Badge tone="primary">{t('admin.disputes.appealed')}</Badge>
                  ) : null}
                  <Link
                    href={`${base}/${item.id}`}
                    className="truncate font-semibold text-primary hover:underline"
                  >
                    {item.listingTitle}
                  </Link>
                </div>
                <p className="text-sm text-muted-foreground">
                  {[
                    t(`dispute.reasons.${item.reason}` as 'dispute.reasons.DAMAGED'),
                    format.money(item.total),
                    item.escalatedAt
                      ? t('admin.disputes.escalatedAt', { at: format.dateTime(item.escalatedAt) })
                      : null,
                    view === 'decided' && item.appealDeadline
                      ? t('admin.disputes.appliesAt', { at: format.dateTime(item.appealDeadline) })
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
