import { cn } from '@argus/ui';
import { Glyph } from '../world/glyph';

/** Siparişteki ürünün küçük resmi; fotoğrafsız ya da silinmiş ilanda simge. */
export function OrderThumb({
  cover,
  className,
}: {
  readonly cover: string | null | undefined;
  readonly className?: string;
}) {
  const box = cn('size-16 shrink-0 rounded-lg bg-muted', className);
  if (!cover) {
    return (
      <span aria-hidden className={cn(box, 'grid place-items-center text-muted-foreground')}>
        <Glyph name="shopping-bag" className="size-1/2" />
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- depodaki 320 px küçük görsel
    <img
      src={cover}
      alt=""
      width={64}
      height={64}
      loading="lazy"
      decoding="async"
      className={cn(box, 'object-cover')}
    />
  );
}
