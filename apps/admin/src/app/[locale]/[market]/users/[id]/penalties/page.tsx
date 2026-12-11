import { Alert, Badge, Card } from '@argus/ui';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { PenaltyForm, RevokeForm } from '../../../../../../components/penalties/forms';
import { NoAccess } from '../../../../../../components/shell';
import { Link } from '../../../../../../i18n/navigation';
import { isUuid } from '../../../../../../lib/penalties';
import { marketSegment } from '../../../../../../lib/staff';
import { formatters } from '../../../../../../server/format';
import { staffAccess } from '../../../../../../server/guard';
import { loadPenaltyHistory } from '../../../../../../server/penalties';

/**
 * Kullanıcının yaptırım geçmişi ve yeni yaptırım (MODERATOR, ADR-0048). Önerilen seviye geçmişe
 * göre seçili gelir; görevli değiştirebilir. Etkin yaptırım gerekçesiyle kaldırılabilir.
 */
export default async function UserPenaltiesPage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/users/[id]/penalties'>) {
  const { market: segment, id } = await params;
  const access = await staffAccess(segment, 'MODERATOR');
  if (!access.ok) return <NoAccess />;
  if (!isUuid(id)) notFound();
  const listing = (await searchParams).listing;
  const listingId = typeof listing === 'string' && isUuid(listing) ? listing : undefined;
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadPenaltyHistory(access.market, id);
  if (!result.ok) {
    if (result.error.status === 404) notFound();
    return <Alert tone="danger">{result.error.message}</Alert>;
  }
  const d = result.data;

  return (
    <div className="flex flex-col gap-6" data-testid="user-penalties">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">{d.user.displayName ?? t('admin.penalties.unnamed')}</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge tone={d.user.status === 'ACTIVE' ? 'neutral' : 'primary'}>
            {t(`admin.penalties.status.${d.user.status}`)}
          </Badge>
          {d.user.until ? (
            <span>{t('admin.penalties.until', { at: format.dateTime(d.user.until) })}</span>
          ) : null}
          <span className="text-muted-foreground">
            {t('admin.penalties.memberSince', { at: format.dateTime(d.user.createdAt) })}
          </span>
        </div>
        <p className="text-sm text-muted-foreground">{t('admin.penalties.auditNotice')}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_24rem]">
        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t('admin.penalties.history')}</h2>
          {d.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('admin.penalties.empty')}</p>
          ) : (
            <ul className="flex flex-col gap-4" data-testid="penalty-history">
              {d.items.map((p) => (
                <li key={p.id} className="flex flex-col gap-2 border-b pb-4 last:border-b-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={p.active ? 'primary' : 'neutral'}>
                      {t(`penalties.levels.${p.level}`)}
                    </Badge>
                    <span className="font-semibold">{t(`penalties.reasons.${p.reason}`)}</span>
                    {p.source === 'AUTOMATED' ? (
                      <Badge tone="neutral">{t('admin.penalties.automated')}</Badge>
                    ) : null}
                    {p.revokedAt ? (
                      <Badge tone="neutral">{t('admin.penalties.revokedBadge')}</Badge>
                    ) : null}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {p.endsAt
                      ? t('admin.penalties.period', {
                          from: format.dateTime(p.startsAt),
                          to: format.dateTime(p.endsAt),
                        })
                      : t('admin.penalties.since', { from: format.dateTime(p.startsAt) })}
                  </p>
                  {p.statement ? (
                    <p className="whitespace-pre-wrap break-words text-sm">{p.statement}</p>
                  ) : null}
                  {p.revokeNote ? (
                    <p className="text-sm">
                      {t('admin.penalties.revokeNote', { note: p.revokeNote })}
                    </p>
                  ) : null}
                  {p.appeal ? (
                    <Link
                      href={`/${marketSegment(access.market)}/penalty-appeals/${p.appeal.id}`}
                      className="text-sm text-primary hover:underline"
                      data-testid="penalty-appeal-link"
                    >
                      {t('admin.penalties.appeal', {
                        status: t(`penalties.appealStatus.${p.appeal.status}`),
                      })}
                    </Link>
                  ) : null}
                  {p.active ? <RevokeForm market={segment} penaltyId={p.id} /> : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">{t('admin.penalties.form.title')}</h2>
          {d.user.status === 'PENDING_DELETION' || d.user.status === 'DELETED' ? (
            <p className="text-sm">{t('penalties.errors.userUnavailable')}</p>
          ) : (
            <PenaltyForm
              market={segment}
              userId={id}
              suggested={d.suggested}
              maxDays={d.maxDays}
              defaultDays={d.defaultDays}
              {...(listingId ? { listingId } : {})}
            />
          )}
        </Card>
      </div>
    </div>
  );
}
