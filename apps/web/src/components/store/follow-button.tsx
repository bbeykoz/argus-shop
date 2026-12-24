'use client';

import { buttonVariants, cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { Link } from '../../i18n/navigation';
import { followStoreAction } from '../../server/actions/stores';

/**
 * Mağaza takibi (giydirme d1): takipçi sayısı ve "Takip et". Hemen döner, sunucu hata verirse
 * geri alınır. Girişsiz kullanıcı giriş sayfasına gider ve bu sayfaya döner. `readOnly`: kendi
 * mağazası ya da başka marketin kullanıcısı; yalnızca sayı.
 */
export function FollowButton({
  slug,
  name,
  initial,
  followers,
  loginHref,
  readOnly = false,
}: {
  readonly slug: string;
  readonly name: string;
  readonly initial: boolean;
  /** Verilmezse sayı çizilmez (takip listesi). */
  readonly followers?: number;
  readonly loginHref?: string;
  readonly readOnly?: boolean;
}) {
  const t = useTranslations('web.storefront');
  const [following, setFollowing] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // Sunucudaki sayı sayfa çizildiğindeki durumu içerir; yalnızca fark eklenir.
  const count =
    followers === undefined ? null : followers + (following ? 1 : 0) - (initial ? 1 : 0);
  const base = (active: boolean) =>
    cn(buttonVariants({ variant: active ? 'outline' : 'default', size: 'sm' }), 'rounded-full');

  return (
    <div className="flex flex-wrap items-center gap-3">
      {count !== null ? (
        <span className="text-sm font-medium tabular-nums" data-testid="store-followers">
          {t('followers', { count })}
        </span>
      ) : null}
      {readOnly ? null : loginHref ? (
        <Link
          href={loginHref as never}
          className={base(false)}
          title={t('followLogin')}
          aria-label={t('followOf', { name })}
          data-testid="follow-login"
        >
          {t('follow')}
        </Link>
      ) : (
        <button
          type="button"
          className={base(following)}
          aria-pressed={following}
          aria-label={following ? t('unfollow', { name }) : t('followOf', { name })}
          disabled={pending}
          data-testid="follow-button"
          onClick={() => {
            const next = !following;
            setFollowing(next);
            setError(null);
            startTransition(async () => {
              const result = await followStoreAction(slug, next);
              if (result.status === 'error') {
                setFollowing(!next);
                setError(result.message ?? null);
              }
            });
          }}
        >
          {following ? t('following') : t('follow')}
        </button>
      )}
      {error ? (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      ) : null}
    </div>
  );
}
