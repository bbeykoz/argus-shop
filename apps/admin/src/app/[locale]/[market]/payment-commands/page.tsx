import { Alert, Badge, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { ActionButton } from '../../../../components/action-button';
import { FinanceNoteForm } from '../../../../components/finance/forms';
import { Pager, ViewNav } from '../../../../components/finance/view-nav';
import { NoAccess } from '../../../../components/shell';
import { COMMAND_VIEWS, commandView } from '../../../../lib/finance';
import { marketSegment } from '../../../../lib/staff';
import { pageOf } from '../../../../lib/users';
import { retryCommandAction } from '../../../../server/actions/finance';
import { loadCommands } from '../../../../server/finance';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';

/**
 * Başarısız kuruluş komutları (FINANCE, ADR-0053): onay (satıcıya aktarım) ve iade komutları
 * kuruluşa ulaşamadıysa yeniden denenir; kuruluş panelinde elle yapıldıysa notla çözüldü
 * işaretlenir. Defter durum geçişinde yazıldığı için iki eylem de defteri değiştirmez.
 */
export default async function PaymentCommandsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/payment-commands'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'FINANCE');
  if (!access.ok) return <NoAccess />;
  const query = await searchParams;
  const view = commandView(query.view);
  const page = pageOf(query.page);
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadCommands(access.market, view, page);
  const market = marketSegment(access.market);
  const base = `/${market}/payment-commands`;
  const views = COMMAND_VIEWS.map((item) => ({
    key: item,
    href: `${base}?view=${item}`,
    label: t(`admin.finance.commands.views.${item}`),
    current: item === view,
  }));
  const pageHref = (target: number) => `${base}?view=${view}&page=${target}`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('admin.finance.commands.title')}</h1>
        <p className="text-muted-foreground">{t('admin.finance.commands.body')}</p>
      </div>
      <ViewNav label={t('admin.finance.commands.views.label')} items={views} />
      {!result.ok ? (
        <Alert tone="danger">{result.error.message}</Alert>
      ) : result.data.items.length === 0 ? (
        <Card>
          <p className="text-muted-foreground">{t(`admin.finance.commands.empty.${view}`)}</p>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="command-list">
          {result.data.items.map((item) => {
            const facts = [
              t('admin.finance.commands.order', { id: item.orderId }),
              t('admin.finance.commands.createdAt', { at: format.dateTime(item.createdAt) }),
              item.resolvedAt
                ? t('admin.finance.commands.resolvedAt', { at: format.dateTime(item.resolvedAt) })
                : null,
            ]
              .filter(Boolean)
              .join(' · ');
            return (
              <li key={item.id}>
                <Card className="flex flex-col gap-3 p-4" data-testid="command-item">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="neutral">{t(`admin.finance.commands.type.${item.type}`)}</Badge>
                    <Badge
                      tone={item.status === 'FAILED' ? 'accent' : 'trust'}
                      data-testid="command-status"
                    >
                      {t(`admin.finance.commands.status.${item.status}`)}
                    </Badge>
                    <span className="text-lg font-bold tabular-nums">
                      {format.money(item.amount)}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">{facts}</p>
                  {item.lastError ? (
                    <p className="text-sm text-accent">
                      {t('admin.finance.lastError', {
                        error: item.lastError,
                        attempts: item.attempts,
                      })}
                    </p>
                  ) : null}
                  {item.resolutionNote ? (
                    <p className="text-sm">
                      {t('admin.finance.note', { note: item.resolutionNote })}
                    </p>
                  ) : null}
                  {item.status === 'FAILED' ? (
                    <div className="grid gap-4 border-t border-border pt-3 md:grid-cols-2">
                      <ActionButton
                        action={retryCommandAction.bind(null, market, item.id)}
                        label={t('admin.finance.commands.retry')}
                        hint={t('admin.finance.commands.retryHint')}
                        testId="command-retry"
                      />
                      <FinanceNoteForm kind="commandResolve" market={market} id={item.id} />
                    </div>
                  ) : null}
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
