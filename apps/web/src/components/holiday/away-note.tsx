import { cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { HolidayScene } from './holiday-scene';

/**
 * Tatildeki satıcının notu (ADR-0136): dönüş günü ve ne yapılabileceği. `listing`: satın alma
 * düğmesinin yerinde; `seller`: satıcı ve mağaza sayfasının başında.
 */
export async function AwayNote({
  until,
  kind,
  className,
}: {
  /** Biçimlenmiş dönüş günü. */
  readonly until: string;
  readonly kind: 'listing' | 'seller';
  readonly className?: string;
}) {
  const t = await getTranslations('web.holiday');
  return (
    <div
      role="note"
      className={cn(
        'flex items-center gap-3 rounded-2xl border border-border bg-muted p-3',
        className,
      )}
      data-testid="seller-away"
    >
      <HolidayScene className="size-14" />
      <div className="flex min-w-0 flex-col gap-0.5 text-sm">
        <p className="font-bold">{t('away')}</p>
        <p className="font-semibold">{t('returns', { date: until })}</p>
        <p className="text-xs text-muted-foreground">{t(`hint.${kind}`)}</p>
      </div>
    </div>
  );
}
