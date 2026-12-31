import { cn } from '@argus/ui';

/** Tatil resmi: güneş, deniz ve palmiye. Süs; ekran okuyucuya görünmez. */
export function HolidayScene({ className }: { readonly className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 96 96"
      className={cn('shrink-0 overflow-hidden rounded-2xl', className)}
    >
      <defs>
        <linearGradient id="holiday-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fb923c" />
          <stop offset="1" stopColor="#fde68a" />
        </linearGradient>
      </defs>
      <rect width="96" height="96" fill="url(#holiday-sky)" />
      <circle cx="62" cy="52" r="15" fill="#fffbeb" />
      <path d="M0 60h96v36H0z" fill="#0e7490" />
      <path
        d="M46 68h32M50 76h22M56 84h12"
        stroke="#fef3c7"
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0.75"
      />
      <path d="M0 96c4-16 20-22 44-14 6 2 10 8 12 14z" fill="#fcd34d" />
      <path
        d="M24 84c2-16 2-30-2-44"
        stroke="#7c2d12"
        strokeWidth="5"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M22 40C14 30 6 32 2 40c8-3 14-2 20 0ZM22 40c-4-12-14-16-20-12 8 1 14 5 20 12ZM22 40c0-13 8-20 17-18-8 4-13 10-17 18ZM22 40c8-9 19-9 24 0-9-3-16-3-24 0ZM22 40c10 0 17 7 16 16-4-8-9-12-16-16Z"
        fill="#166534"
      />
    </svg>
  );
}
