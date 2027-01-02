'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from '../../i18n/navigation';
import { NOTHING } from '../../lib/hidden-cards';
import { useHidden } from './use-hidden';

/** Ana sayfanın sonunda: kaç ürün ve marka gizli, hepsini geri getirme. */
export function HiddenNote() {
  const t = useTranslations('web.hidden');
  const router = useRouter();
  const [{ listings, brands }, write] = useHidden();
  if (listings.length + brands.length === 0) return null;
  return (
    <p
      className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground"
      data-testid="hidden-note"
    >
      {t('note', {
        listings: listings.length,
        brands: brands.length,
        both: String(listings.length > 0 && brands.length > 0),
      })}
      <button
        type="button"
        onClick={() => {
          write(NOTHING);
          router.refresh();
        }}
        className="font-semibold text-foreground underline underline-offset-4 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        data-testid="hidden-reset"
      >
        {t('reset')}
      </button>
    </p>
  );
}
