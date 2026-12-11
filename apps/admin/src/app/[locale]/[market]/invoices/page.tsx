import { getMarketConfig } from '@argus/config';
import { Alert, Badge, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { ActionButton } from '../../../../components/action-button';
import { AutoRefresh } from '../../../../components/finance/auto-refresh';
import { CancelInvoiceForm, RunInvoicesForm } from '../../../../components/finance/invoice-forms';
import { Pager, ViewNav } from '../../../../components/finance/view-nav';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import {
  INVOICE_STATUSES,
  invoiceFilter,
  invoiceQuery,
  periodText,
  previousMonth,
  type InvoiceStatus,
} from '../../../../lib/invoices';
import { marketSegment } from '../../../../lib/staff';
import { pageOf } from '../../../../lib/users';
import { downloadInvoiceAction, retryInvoiceAction } from '../../../../server/actions/invoices';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';
import { loadInvoices } from '../../../../server/invoices';

const TONES: Record<InvoiceStatus, 'trust' | 'accent' | 'neutral'> = {
  ISSUED: 'trust',
  FAILED: 'accent',
  PENDING: 'neutral',
  CANCELLED: 'neutral',
};

/**
 * Komisyon faturaları (FINANCE, ADR-0055): her ayın 1'inde önceki ay için satıcı başına toplu
 * fatura. Görevli listeyi süzer, dönemi elle çalıştırır, başarısız faturayı yeniden dener,
 * kesilmiş faturayı gerekçeyle iptal eder ve PDF'i indirir (indirme denetlenir).
 */
export default async function InvoicesPage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/invoices'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'FINANCE');
  if (!access.ok) return <NoAccess />;
  const query = await searchParams;
  const filter = invoiceFilter(query);
  const page = pageOf(query.page);
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadInvoices(access.market, filter, page);
  const market = marketSegment(access.market);
  const base = `/${market}/invoices`;
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: getMarketConfig(access.market).timeZone,
  }).format(new Date());
  const views = [undefined, ...INVOICE_STATUSES].map((status) => ({
    key: status ?? 'all',
    href: `${base}${invoiceQuery({ ...(status ? { status } : {}), ...(filter.period ? { period: filter.period } : {}) }, 0)}`,
    label: status ? t(`admin.invoices.status.${status}`) : t('admin.invoices.filter.all'),
    current: status === filter.status,
  }));
  const pageHref = (target: number) => `${base}${invoiceQuery(filter, target)}`;
  const pending = result.ok && result.data.items.some((item) => item.status === 'PENDING');

  return (
    <div className="flex flex-col gap-6">
      <AutoRefresh active={pending} />
      <div>
        <h1 className="text-2xl font-bold">{t('admin.invoices.title')}</h1>
        <p className="text-muted-foreground">{t('admin.invoices.body')}</p>
      </div>
      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t('admin.invoices.run.title')}</h2>
        <RunInvoicesForm market={market} defaultPeriod={previousMonth(today)} />
      </Card>
      <section className="flex flex-col gap-3" aria-labelledby="invoice-list">
        <h2 id="invoice-list" className="text-lg font-semibold">
          {t('admin.invoices.list.title')}
        </h2>
        <ViewNav label={t('admin.invoices.filter.status')} items={views} />
        {filter.period ? (
          <p className="text-sm text-muted-foreground">
            {t('admin.invoices.list.period', { period: periodText(filter.period) })}
            {' · '}
            <Link
              href={`${base}${invoiceQuery({ ...(filter.status ? { status: filter.status } : {}) }, 0)}`}
              className="underline"
            >
              {t('admin.invoices.filter.all')}
            </Link>
          </p>
        ) : null}
        {!result.ok ? (
          <Alert tone="danger">{result.error.message}</Alert>
        ) : result.data.items.length === 0 ? (
          <Card>
            <p className="text-muted-foreground">{t('admin.invoices.list.empty')}</p>
          </Card>
        ) : (
          <ul className="flex flex-col gap-3" data-testid="invoice-list">
            {result.data.items.map((item) => {
              const facts = [
                t('admin.invoices.list.period', { period: periodText(item.period) }),
                t('admin.invoices.list.amounts', {
                  net: format.money(item.net) ?? '',
                  vat: format.money(item.vat) ?? '',
                  gross: format.money(item.gross) ?? '',
                }),
                item.issuedAt
                  ? t('admin.invoices.list.issuedAt', { at: format.dateTime(item.issuedAt) })
                  : null,
              ]
                .filter(Boolean)
                .join(' · ');
              const recipient = [
                item.recipientName,
                item.business
                  ? t('admin.invoices.list.business')
                  : t('admin.invoices.list.individual'),
              ].join(' · ');
              return (
                <li key={item.id}>
                  <Card className="flex flex-col gap-3 p-4" data-testid="invoice-item">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={TONES[item.status]} data-testid="invoice-status">
                        {t(`admin.invoices.status.${item.status}`)}
                      </Badge>
                      <span className="font-semibold tabular-nums">{item.number}</span>
                    </div>
                    <p className="text-sm text-muted-foreground">{facts}</p>
                    <p className="text-sm">
                      <Link
                        href={`/${market}/users/${item.sellerId}`}
                        className="font-medium text-primary hover:underline"
                      >
                        {recipient}
                      </Link>
                    </p>
                    {item.error ? (
                      <p className="text-sm text-accent">
                        {t('admin.invoices.list.error', { error: item.error })}
                      </p>
                    ) : null}
                    {item.cancelNote ? (
                      <p className="text-sm text-muted-foreground">
                        {t('admin.invoices.list.cancelNote', { note: item.cancelNote })}
                      </p>
                    ) : null}
                    <div className="flex flex-wrap gap-4 border-t border-border pt-3">
                      {item.status === 'ISSUED' || item.status === 'CANCELLED' ? (
                        <ActionButton
                          action={downloadInvoiceAction.bind(null, market, item.id)}
                          label={t('admin.invoices.download')}
                          variant="outline"
                          testId="invoice-download"
                        />
                      ) : null}
                      {item.status === 'FAILED' ? (
                        <ActionButton
                          action={retryInvoiceAction.bind(null, market, item.id)}
                          label={t('admin.invoices.retry.submit')}
                          testId="invoice-retry"
                        />
                      ) : null}
                      {item.status === 'ISSUED' ? (
                        <div className="min-w-64 flex-1">
                          <CancelInvoiceForm market={market} id={item.id} />
                        </div>
                      ) : null}
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </section>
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
