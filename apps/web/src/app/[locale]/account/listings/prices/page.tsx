import { Alert, buttonVariants, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PriceSheet } from '../../../../../components/bulk-upload/price-sheet';
import { StandingNote } from '../../../../../components/standing';
import { Link } from '../../../../../i18n/navigation';
import { pageContext } from '../../../../../server/context';
import { requireUser } from '../../../../../server/require-user';
import { blocked } from '../../../../../server/standing';
import { actingStore, canListInStoreCategories } from '../../../../../server/stores';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.priceSheet');
  return { title: t('title'), robots: { index: false } };
}

/** Excel ile toplu fiyat ve stok güncelleme (ADR-0151): yalnızca etkin mağazanın sahibi. */
export default async function PriceSheetPage() {
  await requireUser('/account/listings/prices');
  const t = await getTranslations('web.priceSheet');
  const tUpload = await getTranslations('web.bulkUpload');
  const { locale, config } = await pageContext();
  const acting = (await actingStore()) !== null;
  const closed = await blocked('publish');
  const allowed = !acting && !closed && (await canListInStoreCategories());

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/account/listings" className="self-start text-sm text-primary hover:underline">
          ← {tUpload('back')}
        </Link>
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <p className="text-sm text-muted-foreground">
          {t('description', { max: config.stores.bulkUpload.maxRows })}
        </p>
      </div>
      {closed ? <StandingNote testId="price-sheet-closed" /> : null}
      {allowed ? (
        <PriceSheet
          locale={locale}
          lowAt={config.stores.stock.lowAt}
          warnPercent={config.stores.bulkUpload.priceWarnPercent}
        />
      ) : closed ? null : (
        <Card className="flex flex-col items-start gap-3" data-testid="price-sheet-store-only">
          <Alert tone="info">{t(acting ? 'ownerOnly' : 'storeOnly')}</Alert>
          {acting ? null : (
            <Link href="/account/store" className={buttonVariants({ size: 'sm' })}>
              {tUpload('openStore')}
            </Link>
          )}
        </Card>
      )}
    </div>
  );
}
