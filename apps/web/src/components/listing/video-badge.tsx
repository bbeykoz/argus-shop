import { cn } from '@argus/ui';

export function PlayIcon({ size = 12 }: { readonly size?: number }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width={size} height={size} fill="currentColor">
      <path d="M7 4.6v14.8a1 1 0 001.5.9l12-7.4a1 1 0 000-1.8l-12-7.4A1 1 0 007 4.6z" />
    </svg>
  );
}

/** Kart görselinin köşesindeki "Video" işareti (rakip 3b). */
export function VideoBadge({
  label,
  className,
}: {
  readonly label: string;
  readonly className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 text-xs font-semibold text-white',
        className,
      )}
      data-testid="listing-card-video"
    >
      <PlayIcon />
      {label}
    </span>
  );
}
