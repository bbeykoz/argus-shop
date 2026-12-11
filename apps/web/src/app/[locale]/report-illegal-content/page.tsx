import { DSA_NOTICE_REASONS } from '@argus/config';
import { listingSlugParam, type Locale } from '@argus/types';
import { Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { DsaNoticeForm } from '../../../components/dsa-forms';
import { getPathname } from '../../../i18n/navigation';
import { loadPublicListing } from '../../../server/listings';
import { currentUser } from '../../../server/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.dsa');
  return { title: t('title'), robots: { index: false } };
}

/**
 * Yasa dışı içerik bildirimi (DSA md. 16, Faz 7h): giriş gerektirmez. İlan sayfasından gelinirse
 * ilan seçilidir (`?listing=`); alt bilgiden gelen kullanıcı ilan adresini yapıştırır.
 */
export default async function DsaNoticePage({
  searchParams,
}: PageProps<'/[locale]/report-illegal-content'>) {
  const query = await searchParams;
  const t = await getTranslations('web.dsa');
  const tReasons = await getTranslations('dsa.reasons');
  const locale = (await getLocale()) as Locale;
  const listingId = typeof query.listing === 'string' ? query.listing : undefined;
  const [listing, me] = await Promise.all([
    listingId ? loadPublicListing(listingId) : null,
    currentUser(),
  ]);
  const listingPath = listing
    ? getPathname({
        href: {
          pathname: '/listing/[slug]',
          params: { slug: listingSlugParam(listing.slug, listing.id) },
        },
        locale,
      })
    : '';

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-10">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <p className="text-sm text-muted-foreground">{t('intro')}</p>
        <p className="text-sm text-muted-foreground">{t('otherIssues')}</p>
      </div>
      <Card className="flex flex-col gap-4">
        {listing ? (
          <p className="text-sm" data-testid="dsa-listing-title">
            {t('selected', { title: listing.title })}
          </p>
        ) : null}
        <DsaNoticeForm
          listing={listingPath}
          reasons={DSA_NOTICE_REASONS.map((value) => ({ value, label: tReasons(value) }))}
          name={me?.displayName ?? ''}
          email={me?.email ?? ''}
        />
      </Card>
    </div>
  );
}
