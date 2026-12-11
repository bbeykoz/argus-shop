import { Alert, Badge, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { ActionButton } from '../../../../components/action-button';
import { FinanceNoteForm } from '../../../../components/finance/forms';
import { Pager, ViewNav } from '../../../../components/finance/view-nav';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { WITHDRAWAL_VIEWS, withdrawalView } from '../../../../lib/finance';
import { marketSegment } from '../../../../lib/staff';
import { pageOf } from '../../../../lib/users';
import { approveWithdrawalAction } from '../../../../server/actions/finance';
import { loadWithdrawals } from '../../../../server/finance';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';

/**
 * Para çekme kuyruğu (FINANCE, ADR-0034 ve ADR-0053): incelemedekiler (büyük tutar, ilk çekim)
 * onaylanır veya gerekçeyle reddedilir; bekleyen ve başarısız ödemeler izlenir. Ret tutarı
 * satıcının kullanılabilir bakiyesine geri yazar.
 */
export default async function WithdrawalsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/withdrawals'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'FINANCE');
  if (!access.ok) return <NoAccess />;
  const query = await searchParams;
  const view = withdrawalView(query.status);
  const page = pageOf(query.page);
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadWithdrawals(access.market, view, page);
  const market = marketSegment(access.market);
  const base = `/${market}/withdrawals`;
  const views = WITHDRAWAL_VIEWS.map((item) => ({
    key: item,
    href: `${base}?status=${item}`,
    label: t(`admin.finance.withdrawals.views.${item}`),
    current: item === view,
  }));
  const pageHref = (target: number) => `${base}?status=${view}&page=${target}`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('admin.finance.withdrawals.title')}</h1>
        <p className="text-muted-foreground">{t('admin.finance.withdrawals.body')}</p>
      </div>
      <ViewNav label={t('admin.finance.withdrawals.views.label')} items={views} />
      {!result.ok ? (
        <Alert tone="danger">{result.error.message}</Alert>
      ) : result.data.items.length === 0 ? (
        <Card>
          <p className="text-muted-foreground">{t(`admin.finance.withdrawals.empty.${view}`)}</p>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="withdrawal-queue">
          {result.data.items.map((item) => {
            const facts = [
              item.iban ?? t('admin.finance.withdrawals.noIban'),
              t('admin.finance.withdrawals.fee', { fee: format.money(item.fee) ?? '' }),
              t('admin.finance.withdrawals.requestedAt', { at: format.dateTime(item.createdAt) }),
            ].join(' · ');
            const seller = [
              item.seller.displayName ?? t('admin.finance.withdrawals.noName'),
              t('admin.finance.withdrawals.kyc', { level: item.seller.kycLevel }),
              t('admin.finance.withdrawals.accountAge', { days: item.seller.accountAgeDays }),
              t(`admin.users.status.${item.seller.status}`),
            ].join(' · ');
            return (
              <li key={item.id}>
                <Card className="flex flex-col gap-3 p-4" data-testid="withdrawal-item">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      tone={item.status === 'FAILED' ? 'accent' : 'neutral'}
                      data-testid="withdrawal-status"
                    >
                      {t(`admin.finance.withdrawals.status.${item.status}`)}
                    </Badge>
                    <span className="text-lg font-bold tabular-nums">
                      {format.money(item.amount)}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">{facts}</p>
                  <p className="text-sm">
                    <Link
                      href={`/${market}/users/${item.seller.id}`}
                      className="font-medium text-primary hover:underline"
                    >
                      {seller}
                    </Link>
                  </p>
                  {item.lastError ? (
                    <p className="text-sm text-accent">
                      {t('admin.finance.lastError', {
                        error: item.lastError,
                        attempts: item.attempts,
                      })}
                    </p>
                  ) : null}
                  {item.status === 'REVIEW' ? (
                    <div className="grid gap-4 border-t border-border pt-3 md:grid-cols-2">
                      <ActionButton
                        action={approveWithdrawalAction.bind(null, market, item.id)}
                        label={t('admin.finance.withdrawals.approve')}
                        hint={t('admin.finance.withdrawals.approveHint')}
                        testId="withdrawal-approve"
                      />
                      <FinanceNoteForm kind="withdrawalReject" market={market} id={item.id} />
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
