'use client';

import { Button } from '@argus/ui';

/** "Yazdır" (giydirme b2): tarayıcının yazdırma penceresi. */
export function PrintButton({ label }: { readonly label: string }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={() => window.print()}
      data-testid="print-listing"
    >
      <svg
        aria-hidden
        viewBox="0 0 20 20"
        width={16}
        height={16}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
      >
        <path d="M6 7V3h8v4M6 14H4V8h12v6h-2M6 11h8v6H6z" />
      </svg>
      {label}
    </Button>
  );
}
