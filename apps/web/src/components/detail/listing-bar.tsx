import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';

/**
 * İlan sayfasının telefondaki işlem çubuğu (göze çarpanlar 1): fiyat ve düğmeler hep elin altında.
 * Alt menünün yerini alır; geniş ekranda aynı iş yan sütunda ve üstteki özet çubuğundadır.
 */
export async function ListingBar({
  price,
  children,
}: {
  readonly price: string | null;
  readonly children: ReactNode;
}) {
  const t = await getTranslations('web.listingPage');
  return (
    <section
      aria-label={t('bar.label')}
      className="listing-bar fixed inset-x-0 bottom-0 z-30 flex items-center gap-2 border-t border-border bg-card-solid/95 px-4 py-3 shadow-[0_-8px_24px_rgb(0_0_0/0.35)] backdrop-blur lg:hidden print:hidden"
      data-bottom-bar=""
      data-testid="listing-bar"
    >
      <p className="min-w-0 flex-1 truncate text-lg font-extrabold tabular-nums text-price">
        {price}
      </p>
      {children}
    </section>
  );
}
