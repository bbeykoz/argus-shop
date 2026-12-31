import { PARCEL_SIZES } from '@argus/config';
import { formatMoney } from '@argus/i18n';
import { money } from '@argus/types';
import { Alert, buttonVariants, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { BulkUpload } from '../../../../../components/bulk-upload/bulk-upload';
import { StandingNote } from '../../../../../components/standing';
import { Link } from '../../../../../i18n/navigation';
import { bulkCategories } from '../../../../../lib/bulk-upload';
import { pageContext } from '../../../../../server/context';
import { loadCategoryTree, loadPlaces } from '../../../../../server/listings';
import { requireUser } from '../../../../../server/require-user';
import { blocked } from '../../../../../server/standing';
import { actingStore, canListInStoreCategories } from '../../../../../server/stores';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.bulkUpload');
  return { title: t('title'), robots: { index: false } };
}

/**
 * Excel ile toplu ürün yükleme (ADR-0139): şablon, denetim, fotoğraflar ve yayın tek sayfada.
 * Yalnızca etkin mağazanın sahibi; çalışan ilanları tek tek açar.
 */
export default async function BulkUploadPage() {
  await requireUser('/account/listings/upload');
  const t = await getTranslations('web.bulkUpload');
  const { market, locale, config } = await pageContext();
  const acting = (await actingStore()) !== null;
  const closed = await blocked('publish');
  const allowed = !acting && !closed && (await canListInStoreCategories());

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/account/listings" className="self-start text-sm text-primary hover:underline">
          ← {t('back')}
        </Link>
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <p className="text-sm text-muted-foreground">
          {t('description', { max: config.stores.bulkUpload.maxRows })}
        </p>
      </div>
      {closed ? <StandingNote testId="bulk-upload-closed" /> : null}
      {allowed ? (
        <BulkUpload
          market={market}
          locale={locale}
          tree={bulkCategories(await loadCategoryTree(), config.deposit)}
          regions={await loadPlaces()}
          maxPhotos={config.listing.photos.max}
          parcels={PARCEL_SIZES.map((size) => ({
            size,
            price: formatMoney(money(config.shipping.parcelPrices[size], config.currency), locale),
          }))}
        />
      ) : closed ? null : (
        <Card className="flex flex-col items-start gap-3" data-testid="bulk-upload-store-only">
          <Alert tone="info">{t(acting ? 'ownerOnly' : 'storeOnly')}</Alert>
          {acting ? null : (
            <Link href="/account/store" className={buttonVariants({ size: 'sm' })}>
              {t('openStore')}
            </Link>
          )}
        </Card>
      )}
    </div>
  );
}
