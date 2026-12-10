import { Alert, Badge, Card } from '@argus/ui';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AppealDecisionForm } from '../../../../../components/penalties/forms';
import { NoAccess } from '../../../../../components/shell';
import { Link } from '../../../../../i18n/navigation';
import { isUuid } from '../../../../../lib/penalties';
import { marketSegment } from '../../../../../lib/staff';
import { formatters } from '../../../../../server/format';
import { staffAccess } from '../../../../../server/guard';
import { loadAppeal } from '../../../../../server/penalties';

/**
 * İtiraz incelemesi (MODERATOR, DSA md. 20): yaptırım, gerekçesi ve kullanıcının açıklaması.
 * Yaptırımı veren görevli karar veremez; formu görmez.
 */
export default async function AppealPage({
  params,
}: PageProps<'/[locale]/[market]/penalty-appeals/[id]'>) {
  const { market: segment, id } = await params;
  const access = await staffAccess(segment, 'MODERATOR');
  if (!access.ok) return <NoAccess />;
  if (!isUuid(id)) notFound();
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadAppeal(access.market, id);
  if (!result.ok) {
    if (result.error.status === 404) notFound();
    return <Alert tone="danger">{result.error.message}</Alert>;
  }
  const d = result.data;
  const p = d.penalty;
  const root = `/${marketSegment(access.market)}`;

  return (
    <div className="flex flex-col gap-6" data-testid="appeal-detail">
      <div className="flex flex-col gap-1">
        <Link href={`${root}/penalty-appeals`} className="text-sm text-primary hover:underline">
          {t('admin.appeals.back')}
        </Link>
        <h1 className="text-2xl font-bold">{t(`penalties.reasons.${p.reason}`)}</h1>
        <div className="flex flex-wrap gap-2">
          <Badge tone="primary">{t(`penalties.levels.${p.level}`)}</Badge>
          <Badge tone="neutral">{t(`penalties.appealStatus.${d.status}`)}</Badge>
          {p.source === 'AUTOMATED' ? (
            <Badge tone="neutral">{t('admin.penalties.automated')}</Badge>
          ) : null}
        </div>
        <Link
          href={`${root}/users/${d.userId}/penalties`}
          className="text-sm text-primary hover:underline"
        >
          {t('admin.appeals.userHistory')}
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="flex flex-col gap-6">
          <Card className="flex flex-col gap-2 text-sm">
            <h2 className="text-lg font-semibold">{t('admin.appeals.penalty')}</h2>
            <p>
              {p.endsAt
                ? t('admin.penalties.period', {
                    from: format.dateTime(p.startsAt),
                    to: format.dateTime(p.endsAt),
                  })
                : t('admin.penalties.since', { from: format.dateTime(p.startsAt) })}
            </p>
            <p className="whitespace-pre-wrap break-words">
              {p.statement ?? t('admin.appeals.automatedStatement')}
            </p>
          </Card>
          <Card className="flex flex-col gap-2 text-sm">
            <h2 className="text-lg font-semibold">{t('admin.appeals.statement')}</h2>
            <p className="text-muted-foreground">
              {t('admin.appeals.received', { at: format.dateTime(d.createdAt) })}
            </p>
            <p className="whitespace-pre-wrap break-words">{d.statement}</p>
          </Card>
        </div>
        <Card className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">{t('admin.appeals.decision')}</h2>
          {d.decidedAt ? (
            <div className="flex flex-col gap-1 text-sm">
              <p className="font-semibold">{t(`penalties.appealStatus.${d.status}`)}</p>
              <p>{t('admin.appeals.decidedAt', { at: format.dateTime(d.decidedAt) })}</p>
              {d.decisionNote ? (
                <p className="whitespace-pre-wrap break-words">{d.decisionNote}</p>
              ) : null}
            </div>
          ) : d.canDecide ? (
            <AppealDecisionForm market={segment} appealId={d.id} />
          ) : (
            <p className="text-sm">{t('penalties.errors.sameReviewer')}</p>
          )}
        </Card>
      </div>
    </div>
  );
}
