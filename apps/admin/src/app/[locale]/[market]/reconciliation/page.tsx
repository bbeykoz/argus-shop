import { Alert, Badge, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { FinanceNoteForm } from '../../../../components/finance/forms';
import { Pager, ViewNav } from '../../../../components/finance/view-nav';
import { NoAccess } from '../../../../components/shell';
import { ISSUE_VIEWS, issueView } from '../../../../lib/finance';
import { marketSegment } from '../../../../lib/staff';
import { pageOf } from '../../../../lib/users';
import { loadIssues } from '../../../../server/finance';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';

/**
 * Mutabakat farkları (FINANCE, ADR-0035 ve ADR-0053): günlük kuruluş raporu ile yerel kayıtlar
 * arasındaki farklar incelenir ve açıklamayla çözüldü işaretlenir. İşaret defteri değiştirmez.
 */
export default async function ReconciliationPage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/reconciliation'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'FINANCE');
  if (!access.ok) return <NoAccess />;
  const query = await searchParams;
  const view = issueView(query.view);
  const page = pageOf(query.page);
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadIssues(access.market, view, page);
  const market = marketSegment(access.market);
  const base = `/${market}/reconciliation`;
  const views = ISSUE_VIEWS.map((item) => ({
    key: item,
    href: `${base}?view=${item}`,
    label: t(`admin.finance.reconciliation.views.${item}`),
    current: item === view,
  }));
  const pageHref = (target: number) => `${base}?view=${view}&page=${target}`;
  const none = t('admin.finance.reconciliation.none');

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('admin.finance.reconciliation.title')}</h1>
        <p className="text-muted-foreground">{t('admin.finance.reconciliation.body')}</p>
      </div>
      <ViewNav label={t('admin.finance.reconciliation.views.label')} items={views} />
      {!result.ok ? (
        <Alert tone="danger">{result.error.message}</Alert>
      ) : result.data.items.length === 0 ? (
        <Card>
          <p className="text-muted-foreground">{t(`admin.finance.reconciliation.empty.${view}`)}</p>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="issue-list">
          {result.data.items.map((item) => {
            const facts = [
              t('admin.finance.reconciliation.day', { day: format.day(item.day) }),
              t(`admin.finance.reconciliation.entity.${item.entity}`),
              item.reference,
            ].join(' · ');
            const amounts = t('admin.finance.reconciliation.amounts', {
              expected: format.money(item.expected) ?? none,
              actual: format.money(item.actual) ?? none,
            });
            return (
              <li key={item.id}>
                <Card className="flex flex-col gap-3 p-4" data-testid="issue-item">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={item.resolvedAt ? 'trust' : 'accent'}>
                      {t(`admin.finance.reconciliation.kind.${item.kind}`)}
                    </Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">{facts}</p>
                  <p className="text-sm tabular-nums">{amounts}</p>
                  {item.resolutionNote ? (
                    <p className="text-sm">
                      {t('admin.finance.note', { note: item.resolutionNote })}
                    </p>
                  ) : null}
                  {item.resolvedAt ? (
                    <p className="text-xs text-muted-foreground">
                      {t('admin.finance.reconciliation.resolvedAt', {
                        at: format.dateTime(item.resolvedAt),
                      })}
                    </p>
                  ) : (
                    <div className="border-t border-border pt-3 md:w-1/2">
                      <FinanceNoteForm kind="issueResolve" market={market} id={item.id} />
                    </div>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      {result.ok ? (
        <Pager
          label={t('admin.users.pages')}
          previous={
            page > 0 ? { href: pageHref(page - 1), label: t('admin.users.previous') } : null
          }
          next={
            result.data.hasMore ? { href: pageHref(page + 1), label: t('admin.users.next') } : null
          }
        />
      ) : null}
    </div>
  );
}
