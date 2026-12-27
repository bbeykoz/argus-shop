import { useTranslations } from 'next-intl';

const STEPS = ['pay', 'hold', 'release'] as const;

/** Ödeme düğmesinin altında paranın yolu: öde, güvende beklesin, onaylayınca aktarılsın. */
export function EscrowSteps() {
  const t = useTranslations('web.orders.checkout.escrowSteps');
  return (
    <ol
      aria-label={t('label')}
      className="grid grid-cols-3 gap-2 rounded-xl bg-trust/10 p-3 text-center text-xs text-trust"
      data-testid="escrow-steps"
    >
      {STEPS.map((step, i) => (
        <li key={step} className="flex flex-col items-center gap-1.5">
          <span
            aria-hidden
            className="grid size-7 place-items-center rounded-full bg-trust text-sm font-bold text-trust-foreground"
          >
            {i + 1}
          </span>
          {t(step)}
        </li>
      ))}
    </ol>
  );
}
