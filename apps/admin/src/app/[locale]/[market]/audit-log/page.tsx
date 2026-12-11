import { Alert, Button, Card, Input, Select } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { marketSegment } from '../../../../lib/staff';
import { AUDIT_QUERY_KEYS, formatMetadata, pageOf, queryString } from '../../../../lib/users';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';
import { loadAuditLog } from '../../../../server/users';

/**
 * Denetim kaydı (yalnızca ADMIN, ADR-0052): eylem (tam ad veya alan), işlemi yapan, hedef ve gün
 * aralığıyla süzülür. Kayıtlar değiştirilemez; IP yalnızca özet olarak saklanır ve gösterilmez.
 */
export default async function AuditLogPage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/audit-log'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'ADMIN');
  if (!access.ok) return <NoAccess />;
  const query = await searchParams;
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadAuditLog(access.market, query);
  const value = (key: string) => (typeof query[key] === 'string' ? (query[key] as string) : '');
  const base = `/${marketSegment(access.market)}/audit-log`;
  const page = pageOf(query.page);
  const pageLink = (target: number) =>
    `${base}${queryString({ ...query, page: String(target) }, AUDIT_QUERY_KEYS)}`;
  const groups = result.ok ? result.data.groups : [];
  const actions = result.ok ? result.data.actions : [];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('admin.auditLog.title')}</h1>
        <p className="text-muted-foreground">{t('admin.auditLog.body')}</p>
      </div>
      <Card className="flex flex-col gap-4">
        <form method="get" className="flex flex-wrap items-end gap-3" data-testid="audit-filter">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            {t('admin.auditLog.action')}
            <Select name="action" defaultValue={value('action')} className="w-64">
              <option value="">{t('admin.auditLog.anyAction')}</option>
              <optgroup label={t('admin.auditLog.groups')}>
                {groups.map((group) => (
                  <option key={group} value={group}>
                    {t('admin.auditLog.group', { group })}
                  </option>
                ))}
              </optgroup>
              <optgroup label={t('admin.auditLog.actions')}>
                {actions.map((action) => (
                  <option key={action} value={action}>
                    {action}
                  </option>
                ))}
              </optgroup>
            </Select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            {t('admin.auditLog.actor')}
            <Input name="actor" defaultValue={value('actor')} className="w-72" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            {t('admin.auditLog.target')}
            <Input name="target" defaultValue={value('target')} className="w-72" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            {t('admin.auditLog.from')}
            <Input type="date" name="from" defaultValue={value('from')} className="w-40" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            {t('admin.auditLog.to')}
            <Input type="date" name="to" defaultValue={value('to')} className="w-40" />
          </label>
          <Button type="submit" variant="outline">
            {t('admin.auditLog.submit')}
          </Button>
        </form>
        <p className="text-xs text-muted-foreground">{t('admin.auditLog.hint')}</p>

        {!result.ok ? (
          <Alert tone="danger">{result.error.message}</Alert>
        ) : result.data.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('admin.auditLog.empty')}</p>
        ) : (
          <ul className="flex flex-col" data-testid="audit-list">
            {result.data.items.map((entry) => {
              const metadata = formatMetadata(entry.metadata);
              return (
                <li
                  key={entry.id}
                  className="flex flex-col gap-1 border-t border-border py-3 text-sm"
                  data-testid="audit-row"
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <code className="font-semibold">{entry.action}</code>
                    <span className="text-muted-foreground">
                      {format.dateTime(entry.createdAt)}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-3 text-muted-foreground">
                    {t('admin.auditLog.by', {
                      actor: entry.actorName ?? entry.actorId ?? t('admin.auditLog.system'),
                    })}
                    {entry.targetId ? (
                      <Link
                        href={`${base}?target=${entry.targetId}`}
                        className="font-mono text-xs leading-5 hover:underline"
                      >
                        {t('admin.auditLog.targetValue', { id: entry.targetId })}
                      </Link>
                    ) : null}
                  </div>
                  {metadata ? (
                    <details>
                      <summary className="cursor-pointer text-xs text-muted-foreground">
                        {t('admin.auditLog.metadata')}
                      </summary>
                      <pre className="mt-1 overflow-x-auto rounded-md bg-muted p-2 text-xs">
                        {metadata}
                      </pre>
                    </details>
                  ) : null}
                  {entry.userAgent ? (
                    <p className="truncate text-xs text-muted-foreground">
                      {t('admin.auditLog.userAgent', { agent: entry.userAgent })}
                    </p>
                  ) : null}
                </li>
              );
            })}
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
