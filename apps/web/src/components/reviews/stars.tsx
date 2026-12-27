import { cn } from '@argus/ui';
import { filledStars, RATINGS } from '../../lib/reviews';

/** Süsleme karakteri (metin değil; anlamı `label` taşır). */
const STAR = '★';

/**
 * Salt okunur yıldızlar (Faz 8i). Ekran okuyucu yalnızca `label` metnini okur; yıldızlar
 * süsleme. Sunucu ve istemci bileşenlerinde kullanılır (çeviri çağıran verir).
 */
export function Stars({
  rating,
  label,
  className,
  testId,
}: {
  readonly rating: number;
  readonly label: string;
  readonly className?: string;
  readonly testId?: string;
}) {
  const filled = filledStars(rating);
  return (
    <span
      role="img"
      aria-label={label}
      className={cn('inline-flex leading-none', className)}
      data-testid={testId}
      data-rating={rating}
    >
      {RATINGS.map((star) => (
        <span
          key={star}
          aria-hidden
          className={star <= filled ? 'text-warning-foreground' : 'text-muted-foreground/40'}
        >
          {STAR}
        </span>
      ))}
    </span>
  );
}
