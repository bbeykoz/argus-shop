import { formatMoney } from '@argus/i18n';
import { Alert, Badge, buttonVariants, cn } from '@argus/ui';
import type { Money } from '@argus/types';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { randomUUID } from 'node:crypto';
import { Section } from '../../../../components/page-shell';
import { WithdrawForm } from '../../../../components/wallet/withdraw-form';
import { Link } from '../../../../i18n/navigation';
import { maxWithdrawal, periodText, transactionKind, withdrawalTone } from '../../../../lib/wallet';
import { downloadInvoiceAction } from '../../../../server/actions/wallet';
import { pageContext } from '../../../../server/context';
import { requireUser } from '../../../../server/require-user';
import {
  loadInvoices,
  loadTaxInfo,
  loadWallet,
  loadWalletTransactions,
  loadWithdrawals,
} from '../../../../server/wallet';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.wallet');
  return { title: t('title'), robots: { index: false } };
}

/** Cüzdanım: bakiye, para çekme, çekim geçmişi, komisyon faturaları ve hareketler (Faz 5g, 8d). */
export default async function WalletPage({ searchParams }: PageProps<'/[locale]/account/wallet'>) {
  await requireUser('/account/wallet');
  const query = await searchParams;
  const cursor = typeof query.cursor === 'string' ? query.cursor : undefined;
  const t = await getTranslations('web.wallet');
  const { locale, dateTime } = await pageContext();
  const invoiceUnavailable = query.invoice === 'unavailable';
  const [wallet, withdrawals, transactions, taxInfo, invoices] = await Promise.all([
    loadWallet(),
    loadWithdrawals(),
    loadWalletTransactions(cursor),
    loadTaxInfo(),
    loadInvoices(),
  ]);
  if (!wallet) {
    return (
      <Section title={t('title')}>
        <Alert tone="danger">{t('unavailable')}</Alert>
      </Section>
    );
  }
  const money = (value: Money) => formatMoney(value, locale);
  const max = maxWithdrawal(wallet);
  // DAC7 (ADR-0054): eşiği geçen satıcı vergi bilgisini vermeden para çekemez.
  const taxBlocked = Boolean(taxInfo?.required && !taxInfo.completed);
  const open = withdrawals.some((w) => w.status === 'REVIEW' || w.status === 'PENDING');
  const key = randomUUID();
  const amounts = [
    { key: 'available', value: wallet.available },
    { key: 'blocked', value: wallet.blocked },
    { key: 'pending', value: wallet.pending },
    ...(wallet.debt.amountMinor > 0 ? [{ key: 'debt', value: wallet.debt }] : []),
  ] as const;

  return (
    <div className="flex flex-col gap-6">
      <Section title={t('title')} description={t('description')}>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="wallet-summary">
          {amounts.map(({ key: name, value }) => (
            <div key={name} className="flex flex-col gap-1 rounded-lg bg-muted p-3">
              <dt className="text-xs text-muted-foreground">{t(`amounts.${name}`)}</dt>
              <dd className="text-lg font-semibold" data-testid={`wallet-${name}`}>
                {money(value)}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted-foreground">{t('blockedHint')}</p>
        {wallet.debt.amountMinor > 0 ? <Alert tone="warning">{t('debtHint')}</Alert> : null}
      </Section>

      {!wallet.payoutReady ? (
        <Alert tone="info" data-testid="wallet-not-ready">
          {t('notReady')}{' '}
          <Link href="/account/verification" className="font-medium underline">
            {t('notReadyLink')}
          </Link>
        </Alert>
      ) : taxBlocked ? (
        <Alert tone="warning" data-testid="wallet-tax-info">
          {t('taxInfo.required')}{' '}
          <Link href="/account/verification" className="font-medium underline">
            {t('taxInfo.link')}
          </Link>
        </Alert>
      ) : open ? (
        <Alert tone="info" data-testid="wallet-open-withdrawal">
          {t('withdraw.open')}
        </Alert>
      ) : max > 0 ? (
        <WithdrawForm
          key={key}
          currency={wallet.available.currency}
          locale={locale}
          idempotencyKey={key}
          maxMinor={max}
          hint={t('withdraw.hint', {
            min: money(wallet.minWithdrawal),
            fee: money(wallet.fee),
          })}
        />
      ) : (
        <p className="text-sm text-muted-foreground" data-testid="wallet-too-low">
          {t('withdraw.tooLow', { min: money(wallet.minWithdrawal), fee: money(wallet.fee) })}
        </p>
      )}

      <Section title={t('withdrawals.title')}>
        {withdrawals.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('withdrawals.empty')}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border" data-testid="withdrawals">
            {withdrawals.map((w) => (
              <li
                key={w.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3"
                data-testid="withdrawal-row"
              >
                <span className="flex flex-col">
                  <span className="font-medium">{money(w.amount)}</span>
                  <span className="text-xs text-muted-foreground">
                    {dateTime(w.createdAt)}
                    {w.fee.amountMinor > 0
                      ? ` · ${t('withdrawals.fee', { fee: money(w.fee) })}`
                      : ''}
                  </span>
                </span>
                <Badge tone={withdrawalTone(w.status)}>{t(`withdrawals.status.${w.status}`)}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t('invoices.title')} description={t('invoices.description')}>
        {invoiceUnavailable ? (
          <Alert tone="danger" data-testid="invoice-unavailable">
            {t('invoices.unavailable')}
          </Alert>
        ) : null}
        {invoices.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('invoices.empty')}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border" data-testid="invoices">
            {invoices.map((invoice) => (
              <li
                key={invoice.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3"
                data-testid="invoice-row"
              >
                <span className="flex flex-col">
                  <span className="font-medium">{invoice.number}</span>
                  <span className="text-xs text-muted-foreground">
                    {t('invoices.period', { period: periodText(invoice.period) })}
                    {' · '}
                    {t('invoices.amounts', {
                      net: money(invoice.net),
                      vat: money(invoice.vat),
                      gross: money(invoice.gross),
                    })}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <Badge tone={invoice.status === 'ISSUED' ? 'trust' : 'neutral'}>
                    {t(`invoices.status.${invoice.status}`)}
                  </Badge>
                  <form action={downloadInvoiceAction.bind(null, invoice.id)}>
                    <button
                      type="submit"
                      className={buttonVariants({ variant: 'outline', size: 'sm' })}
                      data-testid="invoice-download"
                    >
                      {t('invoices.download')}
                    </button>
                  </form>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t('transactions.title')}>
        {transactions.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('transactions.empty')}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border" data-testid="wallet-transactions">
            {transactions.items.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 py-3"
                data-testid="wallet-transaction"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="line-clamp-2 font-medium">
                    {item.title ?? t(`transactions.kind.${transactionKind(item.kind)}`)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {item.title
                      ? `${t(`transactions.kind.${transactionKind(item.kind)}`)} · `
                      : null}
                    {item.createdAt ? dateTime(item.createdAt) : null}
                    {item.orderId ? (
                      <>
                        {' · '}
                        <Link
                          href={{ pathname: '/account/orders/[id]', params: { id: item.orderId } }}
                          className="underline"
                        >
                          {t('transactions.order')}
                        </Link>
                      </>
                    ) : null}
                  </span>
                </span>
                <span
                  className={cn(
                    'shrink-0 text-sm font-semibold tabular-nums',
                    item.amount.amountMinor < 0 ? 'text-muted-foreground' : 'text-trust',
                  )}
                >
                  {item.amount.amountMinor > 0 ? '+' : ''}
                  {money(item.amount)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {transactions.nextCursor ? (
          <Link
            href={{ pathname: '/account/wallet', query: { cursor: transactions.nextCursor } }}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('transactions.more')}
          </Link>
        ) : null}
      </Section>
    </div>
  );
}
