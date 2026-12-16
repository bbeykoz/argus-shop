import { cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import {
  orderSteps,
  stepIndex,
  stepKey,
  type Fulfillment,
  type OrderStatus,
} from '../../lib/orders';

/** Sipariş adımları; kapanmış veya incelemedeki siparişte gösterilmez. */
export async function OrderProgress({
  fulfillment,
  status,
}: {
  readonly fulfillment: Fulfillment;
  readonly status: OrderStatus;
}) {
  const current = stepIndex(fulfillment, status);
  if (current === -1) return null;
  const t = await getTranslations('web.orders');
  return (
    <ol className="flex flex-wrap gap-2 text-xs" aria-label={t('detail.progress')}>
      {orderSteps(fulfillment).map((step, index) => (
        <li
          key={step}
          aria-current={index === current ? 'step' : undefined}
          className={cn(
            'rounded-full px-2 py-1',
            index < current && 'bg-trust-muted text-trust',
            index === current && 'bg-primary text-primary-foreground',
            index > current && 'bg-muted text-muted-foreground',
          )}
        >
          {t(`step.${stepKey(fulfillment, step)}`)}
        </li>
      ))}
    </ol>
  );
}
