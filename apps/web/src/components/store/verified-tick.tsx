/** Onaylı satıcının mavi tiki (giydirme d1). Anlamı `label` taşır. */
export function VerifiedTick({
  label,
  size = 14,
}: {
  readonly label: string;
  readonly size?: number;
}) {
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className="inline-block shrink-0 align-[-0.125em] text-info"
      data-testid="verified-tick"
    >
      <path
        fill="currentColor"
        d="M12 1.5l2.6 2 3.2-.3 1.2 3 2.8 1.7-.9 3.1.9 3.1-2.8 1.7-1.2 3-3.2-.3-2.6 2-2.6-2-3.2.3-1.2-3-2.8-1.7.9-3.1-.9-3.1L5 6.2l1.2-3 3.2.3z"
      />
      <path
        d="M8 11.2l2.8 2.8 5.2-5.4"
        fill="none"
        className="stroke-info-foreground"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
