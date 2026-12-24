import { cn } from '@argus/ui';

/** Mağaza puanı rozeti (ör. 4,8); anlamı `label` taşır. */
export function RatingBadge({
  text,
  label,
  className,
}: {
  readonly text: string;
  readonly label: string;
  readonly className?: string;
}) {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex items-center rounded-md bg-trust px-1.5 py-0.5 text-xs font-bold tabular-nums text-trust-foreground',
        className,
      )}
    >
      {text}
    </span>
  );
}
