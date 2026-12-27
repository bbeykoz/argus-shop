import { cn } from '@argus/ui';
import type { CSSProperties } from 'react';
import { Glyph } from './glyph';

/** Kategorinin rengi (`categoryLook`): `.category-face` sınıfları bu değişkeni okur. */
export const tintStyle = (tint: string) => ({ '--category-tint': tint }) as CSSProperties;

/** Renkli zeminde beyaz kategori simgesi. */
export function CategoryIcon({
  icon,
  tint,
  className,
}: {
  readonly icon: string;
  readonly tint: string;
  readonly className?: string;
}) {
  return (
    <span
      aria-hidden
      style={tintStyle(tint)}
      className={cn(
        'category-face grid size-11 shrink-0 place-items-center rounded-2xl text-white [&>svg]:size-[55%]',
        className,
      )}
    >
      <Glyph name={icon} strokeWidth={2} />
    </span>
  );
}
