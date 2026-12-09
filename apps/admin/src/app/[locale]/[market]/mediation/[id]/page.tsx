import { Alert, Badge, Card, cn } from '@argus/ui';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ActionButton } from '../../../../../components/action-button';
import { AccountReveal } from '../../../../../components/mediation/account-reveal';
import { MessageForm } from '../../../../../components/mediation/message-form';
import { RejectForm } from '../../../../../components/mediation/reject-form';
import { NoAccess } from '../../../../../components/shell';
import { Link } from '../../../../../i18n/navigation';
import { chronological, isOrderOf, type ChatMessage } from '../../../../../lib/mediation';
import { marketSegment } from '../../../../../lib/staff';
import {
  claimOrderAction,
  releaseOrderAction,
  verifyOrderAction,
} from '../../../../../server/actions/mediation';
import { formatters } from '../../../../../server/format';
import { staffAccess } from '../../../../../server/guard';
import { loadMediationOrder } from '../../../../../server/mediation';

/**
 * Aracılı devir (SUPPORT, ADR-0041): üçlü sohbet, satıcının ilettiği bilgiler (her gösterim
 * kayıtlı), doğrulama veya ret. Yazan işlemler siparişi üstlenen görevliye açıktır.
 */
export default async function MediationOrderPage({
  params,
}: PageProps<'/[locale]/[market]/mediation/[id]'>) {
  const { market: segment, id } = await params;
  const access = await staffAccess(segment, 'SUPPORT');
  if (!access.ok) return <NoAccess />;
  if (!isOrderOf(id, access.market)) notFound();
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadMediationOrder(access.market, id);
  if (!result.ok) {
    if (result.error.status === 404) notFound();
    return <Alert tone="danger">{result.error.message}</Alert>;
  }
  const { order, messages } = result.data;
  const has = (action: (typeof order.actions)[number]) => order.actions.includes(action);
  const can = {
    chat: has('chat'),
    claim: has('claim'),
    account: has('account'),
    verify: has('verify'),
    reject: has('reject'),
    release: has('release'),
  };
  const base = `/${marketSegment(access.market)}/mediation`;

  const author = (message: ChatMessage) =>
    message.side ? t(`digital.chat.sides.${message.side}`) : t('admin.mediation.chat.system');

  return (
    <div className="flex flex-col gap-6" data-testid="mediation-order">
      <div className="flex flex-col gap-1">
        <Link href={base} className="text-sm text-primary hover:underline">
          {t('admin.mediation.back')}
        </Link>
        <h1 className="text-2xl font-bold">{order.listing.title}</h1>
        <p className="text-sm text-muted-foreground">{t('admin.mediation.auditNotice')}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t('admin.mediation.chat.title')}</h2>
          {messages.items.length === 0 ? (
            <p className="text-muted-foreground">{t('admin.mediation.chat.empty')}</p>
          ) : (
            <ol className="flex flex-col gap-2" data-testid="mediation-messages">
              {chronological(messages).map((message) => (
                <li
                  key={message.id}
                  className={cn(
                    'flex flex-col gap-1 rounded-md border p-2 text-sm',
                    message.side === 'SUPPORT' ? 'border-primary/40 bg-primary/5' : 'border-border',
                  )}
                >
                  <span className="text-xs text-muted-foreground">
                    {author(message)} · {format.dateTime(message.createdAt)}
                  </span>
                  {message.systemCode ? (
                    <span className="text-muted-foreground">
                      {t(`digital.chat.system.${message.systemCode}`)}
                    </span>
                  ) : message.redacted ? (
                    <span className="italic opacity-80">{t('web.messages.redacted')}</span>
                  ) : (
                    <span className="whitespace-pre-wrap break-words">{message.body}</span>
                  )}
                  {message.warnings.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {message.warnings.map((warning) => (
                        <Badge key={warning} tone="neutral">
                          {t(
                            `admin.messageReports.warnings.${warning}` as 'admin.messageReports.warnings.iban',
                          )}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
          {can.chat ? (
            <MessageForm market={segment} orderId={order.id} />
          ) : (
            <p className="text-sm text-muted-foreground">
              {messages.open
                ? t('admin.mediation.chat.claimFirst')
                : t('admin.mediation.chat.closed')}
            </p>
          )}
        </Card>

        <div className="flex flex-col gap-6">
          <Card className="flex flex-col gap-2 text-sm">
            <dl className="grid gap-2">
              <dt className="text-muted-foreground">{t('admin.mediation.status')}</dt>
              <dd data-testid="mediation-status">
                {t(`web.orders.status.${order.status}` as 'web.orders.status.PAID')}
              </dd>
              <dt className="text-muted-foreground">{t('admin.mediation.amount')}</dt>
              <dd>{format.money(order.amounts.buyerTotal)}</dd>
              <dt className="text-muted-foreground">{t('admin.mediation.commission')}</dt>
              <dd>{format.money(order.amounts.sellerCommission)}</dd>
              {order.paidAt ? (
                <>
                  <dt className="text-muted-foreground">{t('admin.mediation.paid')}</dt>
                  <dd>{format.dateTime(order.paidAt)}</dd>
                </>
              ) : null}
              <dt className="text-muted-foreground">{t('admin.mediation.account.submitted')}</dt>
              <dd>
                {order.accountSubmittedAt
                  ? format.dateTime(order.accountSubmittedAt)
                  : t('admin.mediation.waitingSeller')}
              </dd>
              {order.deadlines.autoRefund && order.status === 'PAID' ? (
                <>
                  <dt className="text-muted-foreground">{t('admin.mediation.deadline')}</dt>
                  <dd>{format.dateTime(order.deadlines.autoRefund)}</dd>
                </>
              ) : null}
              <dt className="text-muted-foreground">{t('admin.mediation.owner')}</dt>
              <dd data-testid="mediation-owner">
                {order.support.mine
                  ? t('admin.mediation.ownerMe')
                  : order.support.claimed
                    ? t('admin.mediation.ownerOther')
                    : t('admin.mediation.ownerNone')}
              </dd>
            </dl>
          </Card>

          {order.actions.length > 0 ? (
            <Card className="flex flex-col gap-4">
              <h2 className="text-lg font-semibold">{t('admin.mediation.decision')}</h2>
              {can.claim ? (
                <ActionButton
                  action={claimOrderAction.bind(null, segment, order.id)}
                  label={t('admin.mediation.claim')}
                  hint={t('admin.mediation.claimHint')}
                  testId="mediation-claim"
                />
              ) : null}
              {can.account ? <AccountReveal market={segment} orderId={order.id} /> : null}
              {can.verify ? (
                <ActionButton
                  action={verifyOrderAction.bind(null, segment, order.id)}
                  label={t('admin.mediation.verify')}
                  hint={t('admin.mediation.verifyHint')}
                  testId="mediation-verify"
                />
              ) : null}
              {can.reject ? <RejectForm market={segment} orderId={order.id} /> : null}
              {can.release ? (
                <ActionButton
                  action={releaseOrderAction.bind(null, segment, order.id)}
                  label={t('admin.mediation.release')}
                  hint={t('admin.mediation.releaseHint')}
                  variant="outline"
                  testId="mediation-release"
                />
              ) : null}
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
