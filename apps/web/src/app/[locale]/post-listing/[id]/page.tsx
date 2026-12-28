import { withoutStoreOnly } from '@argus/config';
import { Card } from '@argus/ui';
import { EDITABLE_STATUSES } from '@argus/types';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { CategoryStep } from '../../../../components/listing/category-step';
import { DeliveryStep } from '../../../../components/listing/delivery-step';
import { DetailsStep } from '../../../../components/listing/details-step';
import { ListingPreview } from '../../../../components/listing/listing-preview';
import { LocationStep } from '../../../../components/listing/location-step';
import { PhotosStep } from '../../../../components/listing/photos-step';
import { PriceStep } from '../../../../components/listing/price-step';
import { PublishPanel } from '../../../../components/listing/publish-panel';
import { StandingNote } from '../../../../components/standing';
import { isBlocked } from '../../../../lib/standing';
import { VideoField } from '../../../../components/listing/video-field';
import { WizardFrame } from '../../../../components/listing/wizard-frame';
import { redirect } from '../../../../i18n/navigation';
import type { OwnListing, PhotoView } from '../../../../lib/listing-api';
import { parseStep, wizardSteps } from '../../../../lib/listing-wizard';
import { serverEnv } from '../../../../env';
import { pageContext } from '../../../../server/context';
import {
  loadCategorySchema,
  loadCategoryTree,
  loadOwnListing,
  loadPlaces,
} from '../../../../server/listings';
import { loadFeeTable } from '../../../../server/orders';
import { requireUser } from '../../../../server/require-user';
import { canListInStoreCategories } from '../../../../server/stores';

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/post-listing/[id]'>): Promise<Metadata> {
  const t = await getTranslations('web.wizard');
  const listing = await loadOwnListing((await params).id);
  return {
    title: listing && listing.status !== 'DRAFT' ? t('editTitle') : t('title'),
    robots: { index: false },
  };
}

const readyPhotos = (listing: OwnListing) =>
  listing.photos.filter(
    (p): p is PhotoView & { status: 'READY'; failReason: null } => p.status === 'READY',
  );

/** Seçili konum zincirinin her düzeyi için seçenek listeleri (ilk düzey + alt düzeyler). */
async function placeLevels(listing: OwnListing) {
  const chain = listing.location?.path ?? [];
  const levels = [await loadPlaces()];
  for (const place of chain) {
    const children = await loadPlaces(place.id);
    if (children.length === 0) break;
    levels.push(children);
  }
  return { chain, levels };
}

export default async function EditListingPage({
  params,
  searchParams,
}: PageProps<'/[locale]/post-listing/[id]'>) {
  const { id } = await params;
  const me = await requireUser({ pathname: '/post-listing/[id]', params: { id } });
  const publishClosed = isBlocked(me.status, 'publish');
  const listing = await loadOwnListing(id);
  if (!listing) notFound();
  const ctx = await pageContext();
  if (!EDITABLE_STATUSES.includes(listing.status)) {
    redirect({ href: '/account/listings', locale: ctx.locale });
  }

  const type = listing.category.listingType;
  const steps = wizardSteps(type);
  const step = parseStep((await searchParams).step, steps);
  const context = { listingId: listing.id, steps, step };
  const rules = ctx.config.listing;

  const content = await (async () => {
    switch (step) {
      case 'category': {
        const all = await loadCategoryTree();
        return (
          <CategoryStep
            tree={(await canListInStoreCategories()) ? all : withoutStoreOnly(all)}
            context={context}
            currentId={listing.category.id}
          />
        );
      }
      case 'photos':
        return (
          <PhotosStep
            context={context}
            initial={listing.photos}
            max={rules.photos.max}
            min={rules.photos.minByType[type] ?? 0}
          >
            {rules.video.enabled || listing.video ? (
              <VideoField
                listingId={listing.id}
                initial={listing.video}
                maxSeconds={rules.video.maxSeconds}
                maxMegabytes={Math.floor(rules.video.maxBytes / (1024 * 1024))}
              />
            ) : null}
          </PhotosStep>
        );
      case 'price':
        return (
          <PriceStep
            context={context}
            type={type}
            currency={ctx.config.currency}
            priceMinor={listing.priceMinor}
            negotiable={listing.negotiable}
            swap={listing.swap}
          />
        );
      case 'location': {
        const { chain, levels } = await placeLevels(listing);
        return (
          <LocationStep
            context={context}
            market={ctx.market}
            levels={levels}
            chain={chain}
            neighborhood={listing.location?.neighborhood ?? null}
            mapStyleUrl={serverEnv().mapStyleUrl}
          />
        );
      }
      case 'delivery':
        return (
          <DeliveryStep
            context={context}
            type={type}
            delivery={listing.delivery}
            safePayment={listing.safePayment}
            depositMinor={listing.depositMinor}
            parcelSize={listing.parcelSize}
            shippingPayer={listing.shippingPayer}
            market={ctx.market}
            locale={ctx.locale}
            price={listing.price}
            categoryKeys={listing.category.path.map((p) => p.key)}
            mediated={listing.values.mediation === 'mediated'}
            fees={await loadFeeTable()}
          />
        );
      case 'preview': {
        const schema = await loadCategorySchema(listing.category.id);
        const names = Object.fromEntries((schema?.attributes ?? []).map((a) => [a.key, a.name]));
        return (
          <>
            <ListingPreview listing={listing} photos={readyPhotos(listing)} date={ctx.date} />
            {publishClosed ? (
              <Card>
                <StandingNote testId="publish-closed" />
              </Card>
            ) : (
              <PublishPanel
                context={context}
                status={listing.status}
                phoneVerified={me.kycLevel >= 1}
                attributeNames={names}
              />
            )}
          </>
        );
      }
      default: {
        const schema = await loadCategorySchema(listing.category.id);
        if (!schema) notFound();
        return (
          <DetailsStep
            key={listing.updatedAt}
            schema={schema}
            listing={listing}
            context={context}
            locale={ctx.locale}
          />
        );
      }
    }
  })();

  return (
    <WizardFrame
      listingId={listing.id}
      steps={steps}
      current={step}
      status={listing.status}
      rejectCode={listing.rejectCode}
      rejectReason={listing.rejectReason}
    >
      {content}
    </WizardFrame>
  );
}
