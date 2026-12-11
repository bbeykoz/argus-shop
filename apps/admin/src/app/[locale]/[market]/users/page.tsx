import { Alert, Badge, Button, Card, Input, Select } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { marketSegment, USER_VIEW_ROLES } from '../../../../lib/staff';
import { pageOf, queryString, USER_QUERY_KEYS, USER_STATUSES } from '../../../../lib/users';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';
import { loadUsers } from '../../../../server/users';

/**
 * Kullanıcı arama (ADR-0052): herkese açık kimlik, tam e-posta, tam telefon veya görünen ad.
 * E-posta maskeli gösterilir; ayrıntıyı açmak denetim kaydına yazılır.
 */
export default async function UsersPage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/users'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, USER_VIEW_ROLES);
  if (!access.ok) return <NoAccess />;
  const query = await searchParams;
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadUsers(access.market, query);
  const value = (key: string) => (typeof query[key] === 'string' ? (query[key] as string) : '');
  const base = `/${marketSegment(access.market)}/users`;
  const page = pageOf(query.page);
  const pageLink = (target: number) =>
    `${base}${queryString({ ...query, page: String(target) }, USER_QUERY_KEYS)}`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('admin.users.title')}</h1>
        <p className="text-muted-foreground">{t('admin.users.body')}</p>
      </div>
      <Card className="flex flex-col gap-4">
        <form method="get" className="flex flex-wrap items-end gap-3" data-testid="user-search">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            {t('admin.users.search')}
            <Input name="q" defaultValue={value('q')} className="w-72" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            {t('admin.users.statusLabel')}
            <Select name="status" defaultValue={value('status')} className="w-48">
              <option value="">{t('admin.users.any')}</option>
              {USER_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {t(`admin.users.status.${status}`)}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input
              type="checkbox"
              name="staff"
              value="1"
              defaultChecked={value('staff') === '1'}
              className="size-4 accent-primary"
            />
            {t('admin.users.staffOnly')}
          </label>
          <Button type="submit" variant="outline">
            {t('admin.users.submit')}
          </Button>
        </form>
        <p className="text-xs text-muted-foreground">{t('admin.users.hint')}</p>

        {!result.ok ? (
          <Alert tone="danger">{result.error.message}</Alert>
        ) : result.data.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('admin.users.empty')}</p>
        ) : (
          <ul className="flex flex-col" data-testid="user-list">
            {result.data.items.map((user) => (
              <li
                key={user.id}
                className="flex flex-col gap-1 border-t border-border py-3"
                data-testid="user-row"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`${base}/${user.id}`}
                    className="font-semibold text-primary hover:underline"
                  >
                    {user.displayName ?? t('admin.users.unnamed')}
                  </Link>
                  <Badge tone={user.status === 'ACTIVE' ? 'neutral' : 'primary'}>
                    {t(`admin.users.status.${user.status}`)}
                  </Badge>
                  {user.type === 'BUSINESS' ? (
                    <Badge tone="trust">{t('admin.users.business')}</Badge>
                  ) : null}
                  {user.staffRoles.map((role) => (
                    <Badge key={role} tone="accent">
                      {t(`admin.roles.${role}`)}
                    </Badge>
                  ))}
                </div>
                <p className="text-sm text-muted-foreground">
                  {[
                    user.email,
                    t('admin.users.kyc', { level: user.kycLevel }),
                    t('admin.users.joined', { at: format.dateTime(user.createdAt) }),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </li>
            ))}
          </ul>
        )}
        {result.ok && (page > 0 || result.data.hasMore) ? (
          <nav className="flex gap-4 text-sm font-medium" aria-label={t('admin.users.pages')}>
            {page > 0 ? (
              <Link href={pageLink(page - 1)} className="text-primary hover:underline">
                {t('admin.users.previous')}
              </Link>
            ) : null}
            {result.data.hasMore ? (
              <Link href={pageLink(page + 1)} className="text-primary hover:underline">
                {t('admin.users.next')}
              </Link>
            ) : null}
          </nav>
        ) : null}
      </Card>
    </div>
  );
}
