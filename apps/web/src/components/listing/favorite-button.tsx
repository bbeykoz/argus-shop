'use client';

import { cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { Link } from '../../i18n/navigation';
import { toggleFavoriteAction } from '../../server/actions/engagement';

const BASE =
  'inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card/90 shadow-sm hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function Heart({ filled }: { readonly filled: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      width={18}
      height={18}
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={2}
    >
      <path d="M12 21s-7.5-4.6-9.5-9.1C1.1 8.6 3.3 5 6.8 5c2 0 3.4 1.1 4.2 2.4h2C13.8 6.1 15.2 5 17.2 5c3.5 0 5.7 3.6 4.3 6.9C19.5 16.4 12 21 12 21z" />
    </svg>
  );
}

/**
 * Favori (kalp) düğmesi: hemen döner, sunucu hata verirse geri alınır. Girişsiz kullanıcı giriş
 * sayfasına gider ve sonra bu sayfaya döner.
 */
export function FavoriteButton({
  listingId,
  initial,
  loginHref,
}: {
  readonly listingId: string;
  readonly initial: boolean;
  /** Girişsizse giriş sayfası (dönüş adresiyle); girişliyse boş. */
  readonly loginHref?: string;
}) {
  const t = useTranslations('web.favorites');
  const [favorite, setFavorite] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const label = favorite ? t('remove') : t('add');

  if (loginHref) {
    return (
      <Link
        href={loginHref as never}
        className={BASE}
        aria-label={t('add')}
        title={t('loginToSave')}
        data-testid="favorite-login"
      >
        <Heart filled={false} />
      </Link>
    );
  }
  return (
    <>
      <button
        type="button"
        className={cn(BASE, favorite && 'text-danger')}
        aria-pressed={favorite}
        aria-label={label}
        title={error ?? label}
        disabled={pending}
        data-testid="favorite-button"
        onClick={() => {
          const next = !favorite;
          setFavorite(next);
          setError(null);
          startTransition(async () => {
            const result = await toggleFavoriteAction(listingId, next);
            if (result.status === 'error') {
              setFavorite(!next);
              setError(result.message ?? null);
            }
          });
        }}
      >
        <Heart filled={favorite} />
      </button>
      {error ? (
        <span role="alert" className="sr-only">
          {error}
        </span>
      ) : null}
    </>
  );
}
