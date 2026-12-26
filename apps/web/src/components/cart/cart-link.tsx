'use client';

import { buttonVariants } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Link } from '../../i18n/navigation';
import { onCartChange } from './cart-events';
import { CartIcon } from './cart-icon';

/** Üst şeritteki sepet: sayaç sunucudan gelir, sepet değişince sayfa yenilenmeden güncellenir. */
export function CartLink({ initial }: { readonly initial: number }) {
  const t = useTranslations('web.cart');
  const [server, setServer] = useState(initial);
  const [count, setCount] = useState(initial);
  const badge = useRef<HTMLSpanElement>(null);
  // Sayfa yeniden çizilince sunucunun sayısı geçerlidir.
  if (server !== initial) {
    setServer(initial);
    setCount(initial);
  }
  useEffect(
    () =>
      onCartChange((change) => {
        setCount(change.count);
        if (!change.added || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        badge.current?.parentElement?.animate?.(
          [
            { transform: 'scale(1)' },
            { transform: 'scale(1.35) rotate(-8deg)', offset: 0.35 },
            { transform: 'scale(0.92)', offset: 0.7 },
            { transform: 'scale(1)' },
          ],
          { duration: 450, easing: 'ease-out' },
        );
      }),
    [],
  );
  return (
    <Link
      href="/cart"
      className={buttonVariants({ variant: 'ghost', size: 'sm', className: 'max-md:px-2.5' })}
      aria-label={t('navLabel', { count })}
      data-testid="nav-cart"
    >
      <span className="relative inline-flex" data-cart-target>
        <CartIcon />
        <span
          ref={badge}
          hidden={count === 0}
          className="absolute -right-2.5 -top-2 min-w-4.5 rounded-full bg-primary px-1 text-center text-[0.7rem] font-bold leading-[1.125rem] tabular-nums text-primary-foreground"
          data-testid="nav-cart-count"
        >
          {count}
        </span>
      </span>
    </Link>
  );
}
