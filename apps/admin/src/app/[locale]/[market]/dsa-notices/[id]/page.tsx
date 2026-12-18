import { getMarketConfig } from '@argus/config';
import { Alert, Badge, Card } from '@argus/ui';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { DsaResolveForm } from '../../../../../components/penalties/forms';
import { NoAccess } from '../../../../../components/shell';
import { Link } from '../../../../../i18n/navigation';
import { isUuid } from '../../../../../lib/penalties';
import { marketSegment } from '../../../../../lib/staff';
import { formatters } from '../../../../../server/format';
import { staffAccess } from '../../../../../server/guard';
import { loadDsaNotice, loadPenaltyHistory } from '../../../../../server/penalties';

/**
 * DSA bildirimi (MODERATOR, md. 16): gerekçe, bildirenin adı (e-posta gösterilmez), ilan ve aynı
 * ilana gelen diğer bildirimler. İçerik kaldırma ilanı reddeder; görevli isterse satıcıya
 * yaptırımı aynı kararda verir (ADR-0065). Önerilen seviye satıcının geçmişinden gelir.
 */
export default async function DsaNoticePage({
  params,
}: PageProps<'/[locale]/[market]/dsa-notices/[id]'>) {
  const { market: segment, id } = await params;
  const access = await staffAccess(segment, 'MODERATOR');
  if (!access.ok) return <NoAccess />;
  if (!isUuid(id)) notFound();
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadDsaNotice(access.market, id);
  if (!result.ok) {
    if (result.error.status === 404) notFound();
    return <Alert tone="danger">{result.error.message}</Alert>;
  }
  const d = result.data;
  const root = `/${marketSegment(access.market)}`;
  const history =
    d.status === 'OPEN' && d.listing
      ? await loadPenaltyHistory(access.market, d.listing.sellerId)
      : null;
  // Geçmiş okunamazsa öneri uyarıdır; sınırlar market ayarından.
  const config = getMarketConfig(access.market).penalties;
  const penaltyDefaults = history?.ok
    ? {
        suggested: history.data.suggested,
        maxDays: history.data.maxDays,
        defaultDays: history.data.defaultDays,
      }
    : { suggested: 'WARNING' as const, maxDays: config.maxDays, defaultDays: config.defaultDays };

  return (
    <div className="flex flex-col gap-6" data-testid="dsa-detail">
      <div className="flex flex-col gap-1">
        <Link href={`${root}/dsa-notices`} className="text-sm text-primary hover:underline">
          {t('admin.dsa.back')}
        </Link>
        <h1 className="text-2xl font-bold">{t(`dsa.reasons.${d.reason}`)}</h1>
        <div className="flex flex-wrap gap-2 text-sm">
          <Badge tone="neutral">{t('admin.dsa.reference', { reference: d.reference })}</Badge>
          {d.relatedNotices > 0 ? (
            <Badge tone="primary">{t('admin.dsa.related', { count: d.relatedNotices })}</Badge>
          ) : null}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_24rem]">
        <div className="flex flex-col gap-6">
          <Card className="flex flex-col gap-2 text-sm">
            <h2 className="text-lg font-semibold">{t('admin.dsa.explanation')}</h2>
            <p className="text-muted-foreground">
              {t('admin.dsa.reporter', {
                name: d.reporterName ?? t('dsa.anonymousName'),
                at: format.dateTime(d.verifiedAt ?? d.createdAt),
              })}
            </p>
            <p className="whitespace-pre-wrap break-words">{d.explanation}</p>
          </Card>
          <Card className="flex flex-col gap-2 text-sm">
            <h2 className="text-lg font-semibold">{t('admin.dsa.listing')}</h2>
            {d.listing ? (
              <>
                <Link
                  href={`${root}/moderation/${d.listing.id}`}
                  className="font-semibold text-primary hover:underline"
                >
                  {d.listing.title}
                </Link>
                <p>{t(`listing.status.${d.listing.status}` as 'listing.status.ACTIVE')}</p>
                <Link
                  href={`${root}/users/${d.listing.sellerId}/penalties?listing=${d.listing.id}`}
                  className="text-primary hover:underline"
                >
                  {t('admin.dsa.sellerPenalties')}
                </Link>
              </>
            ) : (
              <p>{t('admin.dsa.listingGone')}</p>
            )}
          </Card>
        </div>
        <Card className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">{t('admin.dsa.decision')}</h2>
          {d.status === 'RESOLVED' && d.decision ? (
            <div className="flex flex-col gap-1 text-sm">
              <p className="font-semibold">{t(`dsa.decisions.${d.decision}`)}</p>
              {d.decidedAt ? (
                <p>{t('admin.appeals.decidedAt', { at: format.dateTime(d.decidedAt) })}</p>
              ) : null}
              {d.decisionNote ? (
                <p className="whitespace-pre-wrap break-words">{d.decisionNote}</p>
              ) : null}
              {d.penalty ? (
                <div className="mt-2 flex flex-col gap-1" data-testid="dsa-linked-penalty">
                  <Link
                    href={`${root}/users/${d.penalty.userId}/penalties`}
                    className="font-semibold text-primary hover:underline"
                  >
                    {t('admin.dsa.linkedPenalty', {
                      level: t(`penalties.levels.${d.penalty.level}`),
                      reason: t(`penalties.reasons.${d.penalty.reason}`),
                    })}
                  </Link>
                  {d.penalty.revokedAt ? (
                    <p className="text-muted-foreground">
                      {t('admin.dsa.linkedRevoked', { at: format.dateTime(d.penalty.revokedAt) })}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : (
            <DsaResolveForm
              market={segment}
              noticeId={d.id}
              suggested={penaltyDefaults.suggested}
              maxDays={penaltyDefaults.maxDays}
              defaultDays={penaltyDefaults.defaultDays}
            />
          )}
        </Card>
      </div>
    </div>
  );
}
