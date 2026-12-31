import { posterKind, posterPath } from '@argus/config';
import { formatPrice } from '@argus/i18n';
import { Alert } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { attributeText } from '../../../../../../components/listing/listing-preview';
import { Section } from '../../../../../../components/page-shell';
import { PosterStudio } from '../../../../../../components/poster/poster-studio';
import { serverEnv } from '../../../../../../env';
import { Link } from '../../../../../../i18n/navigation';
import { posterFacts } from '../../../../../../lib/poster';
import { pageContext } from '../../../../../../server/context';
import { loadOwnListing } from '../../../../../../server/listings';
import { requireUser } from '../../../../../../server/require-user';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.poster');
  return { title: t('title'), robots: { index: false } };
}

/**
 * Camına as (ADR-0143): aracın camına ya da evin penceresine asılacak A4 afiş. Karekod sunucuda
 * çizilir (dış hizmete gitmez). Afişte telefon numarası yoktur: okutan ilanı açar, oradan yazar.
 */
export default async function PosterPage({
  params,
}: PageProps<'/[locale]/account/listings/[id]/poster'>) {
  const { id } = await params;
  await requireUser({ pathname: '/account/listings/[id]/poster', params: { id } });
  const listing = await loadOwnListing(id);
  const kind = listing ? posterKind(listing.category.path.at(-1)?.key ?? '') : null;
  if (!listing || !kind || listing.number === undefined) notFound();
  const [t, tListing] = await Promise.all([
    getTranslations('web.poster'),
    getTranslations('web.listing'),
  ]);
  const { market, locale, date } = await pageContext();
  const url = new URL(posterPath(listing.number), serverEnv().siteUrls[market]);
  const svg = await QRCode.toString(url.href, {
    type: 'svg',
    margin: 0,
    errorCorrectionLevel: 'M',
  });
  const root = listing.category.path[0]?.key ?? '';
  const yesNo = (value: boolean) => tListing(value ? 'yes' : 'no');

  return (
    <Section title={t('title')} description={t('description')}>
      <Link href="/account/listings" className="text-sm text-primary hover:underline">
        ← {t('back')}
      </Link>
      {listing.status === 'ACTIVE' ? null : (
        <Alert tone="info" data-testid="poster-not-active">
          {t('notActive')}
        </Alert>
      )}
      <PosterStudio
        kind={kind}
        title={listing.title}
        price={listing.price ? formatPrice(listing.price, locale) : null}
        facts={posterFacts(root, listing.attributes).map((attribute) => ({
          name: attribute.name,
          value: attributeText(attribute, locale, yesNo, date),
        }))}
        place={(listing.location?.path.map((p) => p.name) ?? []).slice(-2).reverse().join(', ')}
        number={listing.number}
        address={`${url.host}${url.pathname}`}
        qr={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
        scans={listing.posterScans ?? 0}
      />
    </Section>
  );
}
