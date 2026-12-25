'use client';

import { Alert, Button, buttonVariants } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { IDLE, type FormState } from '@argus/bff';
import { Link } from '../../i18n/navigation';
import type { OrderAction } from '../../lib/orders';
import { orderActAction, payOrderAction } from '../../server/actions/orders';
import { FormAlert, SubmitButton } from '../form-parts';

type Kind = 'pay' | 'approve' | 'cancel' | 'forfeit';

const KIND: Partial<Record<OrderAction, Kind>> = {
  pay: 'pay',
  approved: 'approve',
  cancelledByBuyer: 'cancel',
  cancelledBySeller: 'cancel',
  codCancelledByBuyer: 'cancel',
  codCancelledBySeller: 'cancel',
  depositForfeited: 'forfeit',
};

/**
 * Durum işlemleri: öde, onayla, iptal; kaporada alıcının vazgeçmesi (Faz 8h). Geri
 * alınamayanlar onay ister. Sorun bildirimi (uyuşmazlık, kanıtlı form) ayrı ekranda (Faz 7g).
 */
export function OrderActions({
  orderId,
  actions,
  checkoutGroupId = null,
  deposit = false,
}: {
  readonly orderId: string;
  /** Sepetten açılan sipariş: tek başına ödenmez, birlikte ödeme sayfasına gidilir. */
  readonly checkoutGroupId?: string | null;
  readonly actions: readonly OrderAction[];
  /** Kapora siparişi: onay ve iptal metinleri randevuya göre. */
  readonly deposit?: boolean;
}) {
  const t = useTranslations('web.orders');
  const kinds = [...new Set(actions.map((a) => KIND[a]).filter((k): k is Kind => !!k))];
  if (kinds.length === 0) return null;
  return (
    <div className="flex flex-col gap-2" data-testid="order-actions">
      {kinds.map((kind) =>
        kind === 'pay' && checkoutGroupId ? (
          <Link
            key={kind}
            href={{ pathname: '/cart/order/[id]', params: { id: checkoutGroupId } }}
            className={buttonVariants({ variant: 'trust' })}
            data-testid="order-pay-together"
          >
            {t('actions.payTogether')}
          </Link>
        ) : (
          <ActionButton key={kind} orderId={orderId} kind={kind} deposit={deposit} />
        ),
      )}
    </div>
  );
}

function ActionButton({
  orderId,
  kind,
  deposit,
}: {
  readonly orderId: string;
  readonly kind: Kind;
  readonly deposit: boolean;
}) {
  const t = useTranslations('web.orders');
  const [confirming, setConfirming] = useState(false);
  const [state, action] = useActionState(
    async (): Promise<FormState> =>
      kind === 'pay' ? payOrderAction(orderId) : orderActAction(orderId, kind),
    IDLE as FormState,
  );
  const variant = kind === 'pay' || kind === 'approve' ? 'trust' : 'outline';
  if (kind !== 'pay' && !confirming) {
    return (
      <Button
        type="button"
        variant={variant}
        onClick={() => setConfirming(true)}
        data-testid={`order-${kind}`}
      >
        {t(`actions.${deposit && kind === 'approve' ? 'approveDeposit' : kind}`)}
      </Button>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-2">
      {kind !== 'pay' ? (
        <Alert tone="warning">
          {t(`confirm.${deposit && kind === 'approve' ? 'approveDeposit' : kind}`)}
        </Alert>
      ) : null}
      <FormAlert state={state} />
      <div className="flex gap-2">
        <SubmitButton variant={variant} data-testid={`order-${kind}-confirm`}>
          {kind === 'pay' ? t('actions.pay') : t('confirm.yes')}
        </SubmitButton>
        {kind !== 'pay' ? (
          <Button type="button" variant="ghost" onClick={() => setConfirming(false)}>
            {t('confirm.no')}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
