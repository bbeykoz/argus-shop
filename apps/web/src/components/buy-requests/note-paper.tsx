import type { CategoryLook } from '@argus/config';
import { cn } from '@argus/ui';
import type { ReactNode } from 'react';
import { NOTE_STRIPS, tornStrips } from '../../lib/buy-requests';
import { tintStyle } from '../world/category-icon';
import { Glyph } from '../world/glyph';

/**
 * Duvar ilanı kâğıdı (ADR-0134): rengi kategoriden gelir, altındaki koparılmış her şerit gelen bir
 * öneridir. Şeritler görseldir; öneri sayısı kâğıtta yazıyla da durur.
 */
export function NotePaper({
  look,
  offerCount,
  className,
  children,
}: {
  readonly look: CategoryLook;
  readonly offerCount: number;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  const torn = tornStrips(offerCount);
  return (
    <div className={cn('want-note', className)} style={tintStyle(look.tint)}>
      <div className="want-paper">{children}</div>
      <div aria-hidden className="want-strips">
        {Array.from({ length: NOTE_STRIPS }, (_, i) => (
          <span key={i} className="want-strip" data-torn={torn.has(i) || undefined}>
            <Glyph name={look.icon} className="size-4" strokeWidth={2} />
          </span>
        ))}
      </div>
    </div>
  );
}
