import { Alert, Badge, Card } from '@argus/ui';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { NoAccess } from '../../../../../components/shell';
import { RolesForm } from '../../../../../components/users/roles-form';
import { Link } from '../../../../../i18n/navigation';
import { hasRole, marketSegment, USER_VIEW_ROLES } from '../../../../../lib/staff';
import { isUserId } from '../../../../../lib/users';
import { formatters } from '../../../../../server/format';
import { staffAccess } from '../../../../../server/guard';
import { loadUser } from '../../../../../server/users';

/**
 * Kullanıcı ayrıntısı (ADR-0052): hesap ve doğrulama durumu (iletişim maskeli), etkinlik
 * sayıları, kurumsal başvuru ve role göre bağlantılar. Rol düzenleme yalnızca ADMIN'de.
 */
export default async function UserDetailPage({
  params,
}: PageProps<'/[locale]/[market]/users/[id]'>) {
  const { market: segment, id } = await params;
  const access = await staffAccess(segment, USER_VIEW_ROLES);
  if (!access.ok) return <NoAccess />;
  if (!isUserId(id)) notFound();
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadUser(access.market, id);
  if (!result.ok) {
    if (result.error.status === 404) notFound();
    return <Alert tone="danger">{result.error.message}</Alert>;
  }
  const u = result.data;
  const base = `/${marketSegment(access.market)}`;
  const yes = (on: boolean) => t(on ? 'admin.users.yes' : 'admin.users.no');
  const contact = (value: string | null, verified: boolean) =>
    t('admin.users.contact', { value: value ?? t('admin.users.none'), verified: String(verified) });
  const isAdmin = hasRole(access.staff, 'ADMIN');
  const canPenalties = hasRole(access.staff, 'MODERATOR');
  const canBusiness = hasRole(access.staff, 'RISK');
  const language = t(`common.language.${u.locale as 'tr' | 'bg' | 'en'}`);
  const counts = [
    ['listings', u.counts.listings],
    ['activeListings', u.counts.activeListings],
    ['ordersAsBuyer', u.counts.ordersAsBuyer],
    ['ordersAsSeller', u.counts.ordersAsSeller],
    ['openDisputes', u.counts.openDisputes],
    ['penalties', u.counts.penalties],
    ['activePenalties', u.counts.activePenalties],
  ] as const;

  return (
    <div className="flex flex-col gap-6" data-testid="user-detail">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">{u.displayName ?? t('admin.users.unnamed')}</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge tone={u.status === 'ACTIVE' ? 'neutral' : 'primary'} data-testid="user-status">
            {t(`admin.users.status.${u.status}`)}
          </Badge>
          {u.until ? <span>{t('admin.users.until', { at: format.dateTime(u.until) })}</span> : null}
          {u.type === 'BUSINESS' ? <Badge tone="trust">{t('admin.users.business')}</Badge> : null}
          {u.staffRoles.map((role) => (
            <Badge key={role} tone="accent">
              {t(`admin.roles.${role}`)}
            </Badge>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">{t('admin.users.auditNotice')}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t('admin.users.account')}</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">{t('admin.users.fields.publicId')}</dt>
            <dd className="break-all font-mono text-xs" data-testid="user-public-id">
              {u.publicId}
            </dd>
            <dt className="text-muted-foreground">{t('admin.users.fields.email')}</dt>
            <dd data-testid="user-email">{contact(u.email, u.emailVerified)}</dd>
            <dt className="text-muted-foreground">{t('admin.users.fields.phone')}</dt>
            <dd>{contact(u.phone, u.phoneVerified)}</dd>
            <dt className="text-muted-foreground">{t('admin.users.fields.kycLevel')}</dt>
            <dd data-testid="user-kyc">{u.kycLevel}</dd>
            <dt className="text-muted-foreground">{t('admin.users.fields.identity')}</dt>
            <dd>{yes(u.identityVerified)}</dd>
            <dt className="text-muted-foreground">{t('admin.users.fields.twoFactor')}</dt>
            <dd data-testid="user-2fa">{yes(u.twoFactorEnabled)}</dd>
            <dt className="text-muted-foreground">{t('admin.users.fields.language')}</dt>
            <dd>{language}</dd>
            <dt className="text-muted-foreground">{t('admin.users.fields.createdAt')}</dt>
            <dd>{format.dateTime(u.createdAt)}</dd>
            {u.deletionScheduledFor ? (
              <>
                <dt className="text-muted-foreground">{t('admin.users.fields.deletion')}</dt>
                <dd>{format.dateTime(u.deletionScheduledFor)}</dd>
              </>
            ) : null}
          </dl>
        </Card>

        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t('admin.users.activity')}</h2>
          <dl
            className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-sm"
            data-testid="user-counts"
          >
            {counts.map(([key, count]) => (
              <div key={key} className="contents">
                <dt className="text-muted-foreground">{t(`admin.users.counts.${key}`)}</dt>
                <dd className="text-right font-semibold">{count}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-4 text-sm font-medium">
            {canPenalties ? (
              <Link
                href={`${base}/users/${u.id}/penalties`}
                className="text-primary hover:underline"
                data-testid="user-penalties-link"
              >
                {t('admin.users.links.penalties')}
              </Link>
            ) : null}
            {isAdmin ? (
              <Link
                href={`${base}/audit-log?target=${u.id}`}
                className="text-primary hover:underline"
                data-testid="user-audit-link"
              >
                {t('admin.users.links.audit')}
              </Link>
            ) : null}
          </div>
        </Card>

        {u.business ? (
          <Card className="flex flex-col gap-3" data-testid="user-business">
            <h2 className="text-lg font-semibold">{t('admin.users.businessTitle')}</h2>
            <p className="text-sm">
              {u.business.legalName} · {t(`admin.businessReviews.status.${u.business.status}`)}
            </p>
            {u.business.submittedAt ? (
              <p className="text-sm text-muted-foreground">
                {t('admin.businessReviews.submittedAt', {
                  at: format.dateTime(u.business.submittedAt),
                })}
              </p>
            ) : null}
            {u.business.status !== 'DRAFT' && canBusiness ? (
              <Link
                href={`${base}/business-reviews/${u.id}`}
                className="text-sm font-medium text-primary hover:underline"
              >
                {t('admin.users.links.business')}
              </Link>
            ) : null}
          </Card>
        ) : null}

        {isAdmin ? (
          <Card className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">{t('admin.users.roles.title')}</h2>
            {access.staff.id === u.publicId ? (
              <p className="text-sm">{t('staff.errors.selfRoles')}</p>
            ) : (
              <RolesForm
                market={segment}
                userId={u.id}
                roles={u.staffRoles}
                markets={u.staffMarkets}
                manageable={access.staff.staffMarkets}
              />
            )}
          </Card>
        ) : null}
      </div>
    </div>
  );
}
