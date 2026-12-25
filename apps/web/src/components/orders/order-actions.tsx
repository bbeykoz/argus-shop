'use client';

import { Alert, Button, buttonVariants } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { IDLE, type FormState } from '@argus/bff';
import { Link } from '../../i18n/navigation';
import type { OrderAction } from '../../lib/orders';
import { orderActAction, payOrderAction } from '../../server/actions/orders';
import { FormAlert, SubmitButton } from '../form-parts';

type Kind = 'pay' | 'abandon' | 'approve' | 'cancel' | 'forfeit';

const KIND: Partial<Record<OrderAction, Kind>> = {
  pay: 'pay',
  abandon: 'abandon',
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
  fromOffer = false,
}: {
  readonly orderId: string;
  /** Sepetten açılan sipariş: tek başına ödenmez, birlikte ödeme sayfasına gidilir. */
  readonly checkoutGroupId?: string | null;
  readonly actions: readonly OrderAction[];
  /** Kapora siparişi: onay ve iptal metinleri randevuya göre. */
  readonly deposit?: boolean;
  /** Teklifle açılan sipariş: vazgeçilince teklif yeniden kullanılamaz. */
  readonly fromOffer?: boolean;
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
          <ActionButton
            key={kind}
            orderId={orderId}
            kind={kind}
            variantOf={
              deposit && kind === 'approve'
                ? 'approveDeposit'
                : fromOffer && kind === 'abandon'
                  ? 'abandonOffer'
                  : kind
            }
          />
        ),
      )}
    </div>
  );
}

function ActionButton({
  orderId,
  kind,
  variantOf,
}: {
  readonly orderId: string;
  readonly kind: Kind;
  /** Onay metni: kapora ve teklifli siparişte farklıdır. */
  readonly variantOf: Kind | 'approveDeposit' | 'abandonOffer';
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
        {t(`actions.${variantOf === 'approveDeposit' ? variantOf : kind}`)}
      </Button>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-2">
      {variantOf !== 'pay' ? <Alert tone="warning">{t(`confirm.${variantOf}`)}</Alert> : null}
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
