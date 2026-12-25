/** Sepet simgesi (üst şerit, düğmeler, boş sepet). */
export function CartIcon({ size = 20 }: { readonly size?: number }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2.5 3.5h2.6l2.5 12.2a1.6 1.6 0 0 0 1.6 1.3h8.3a1.6 1.6 0 0 0 1.6-1.2l1.9-7.8H6" />
      <circle cx="9.6" cy="20.4" r="1.3" />
      <circle cx="17.2" cy="20.4" r="1.3" />
    </svg>
  );
}
