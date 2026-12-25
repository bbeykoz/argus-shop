'use client';

import { buttonVariants } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Link } from '../../i18n/navigation';
import { MERGE_NOTICE_COOKIE } from '../../lib/guest-cart';

/**
 * Girişten sonra bir kez (giydirme d5): ziyaretçiyken eklenen ürünler hesabın sepetine geçti.
 * Ürün fotoğrafları yelpaze gibi açılır. Bilgi çerezi gösterilir gösterilmez silinir.
 */
export function CartWelcome({
  merged,
  skipped,
  full,
  photos,
}: {
  readonly merged: number;
  readonly skipped: number;
  readonly full: number;
  readonly photos: readonly string[];
}) {
  const t = useTranslations('web.cart.welcome');
  const [open, setOpen] = useState(true);
  useEffect(() => {
    document.cookie = `${MERGE_NOTICE_COOKIE}=; path=/; max-age=0`;
  }, []);
  if (!open) return null;
  return (
    <aside
      role="status"
      className="mx-auto mt-4 w-full max-w-6xl px-4 motion-safe:animate-[cart-welcome_0.5s_ease-out]"
      data-testid="cart-welcome"
    >
      <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-primary/40 bg-gradient-to-r from-primary/20 via-card-solid to-card-solid p-4 shadow-lg">
        {photos.length > 0 ? (
          <div className="flex pl-3" aria-hidden>
            {photos.map((photo, i) => (
              // Depodaki 320 px küçük görsel.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={photo}
                src={photo}
                alt=""
                width={56}
                height={64}
                className="-ml-3 h-16 w-14 rounded-lg border-2 border-card-solid object-cover shadow-md"
                style={{ transform: `rotate(${(i - (photos.length - 1) / 2) * 7}deg)` }}
              />
            ))}
          </div>
        ) : null}
        <div className="min-w-0 flex-1">
          <p className="font-bold">
            {t(merged > 0 ? 'title' : full > 0 ? 'titleFull' : 'titleEmpty')}
          </p>
          <p className="text-sm text-muted-foreground">
            {[
              ...(merged > 0 ? [t('merged', { count: merged })] : []),
              ...(skipped > 0 ? [t('skipped', { count: skipped })] : []),
              ...(full > 0 ? [t('full', { count: full })] : []),
            ].join(' ')}
          </p>
        </div>
        {merged + full > 0 ? (
          <Link
            href="/cart"
            className={buttonVariants({ size: 'sm' })}
            onClick={() => setOpen(false)}
          >
            {t('cta')}
          </Link>
        ) : null}
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-full p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label={t('close')}
          data-testid="cart-welcome-close"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden
          >
            <path d="M3 3l10 10M13 3L3 13" />
          </svg>
        </button>
      </div>
    </aside>
  );
}
