import { Badge, buttonVariants, cn } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { CodeUploadForm } from '../../../../../../components/digital/code-upload-form';
import { DeleteCodeButton } from '../../../../../../components/digital/delete-code-button';
import { StockForm } from '../../../../../../components/digital/stock-form';
import { VariantEditor } from '../../../../../../components/variants/variant-editor';
import { Section } from '../../../../../../components/page-shell';
import { Link } from '../../../../../../i18n/navigation';
import { CODE_STATUSES, codeStatus } from '../../../../../../lib/digital';
import { isUuid } from '../../../../../../lib/listing-api';
import { pageContext } from '../../../../../../server/context';
import { loadListingCodes } from '../../../../../../server/digital';
import { loadOwnListing, loadVariantEditor } from '../../../../../../server/listings';
import { requireUser } from '../../../../../../server/require-user';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.digital.stock');
  return { title: t('pageTitle'), robots: { index: false } };
}

const TONES = { AVAILABLE: 'trust', RESERVED: 'accent', SOLD: 'neutral' } as const;

/**
 * Dijital ilanın kodları ve stoku (satıcı, Faz 6g) ile mağaza ürününün stoğu (giydirme d3): anında teslimde kod yükleme ve kod listesi
 * (yalnızca son karakterler), elle teslimde stok adedi. Hesap satışında stok yoktur (tek hesap).
 */
export default async function ListingStockPage({
  params,
  searchParams,
}: PageProps<'/[locale]/account/listings/[id]/stock'>) {
  const { id } = await params;
  await requireUser({ pathname: '/account/listings/[id]/stock', params: { id } });
  const listing = await loadOwnListing(id);
  // Mağaza ürünü (giydirme d3) aynı sayfada; dijital kod bölümü yalnızca kodlu ilanda.
  if (!listing || (!listing.digital && !listing.storeStock)) notFound();
  if (listing.digital?.delivery === 'ACCOUNT') notFound();
  const query = await searchParams;
  const status = codeStatus(query.status);
  const cursor = isUuid(query.cursor) ? query.cursor : undefined;
  const t = await getTranslations('web.digital');
  const { config, dateTime } = await pageContext();
  const instant = listing.digital?.delivery === 'INSTANT';
  // Beden ve renk (ADR-0138): yalnızca mağaza ürününde ve kategoride bu alanlar varsa.
  const variants = listing.storeStock ? await loadVariantEditor(listing.id) : null;
  const optioned = variants !== null && variants.items.length > 0;
  const codes = instant ? await loadListingCodes(listing.id, status, cursor) : null;

  return (
    <Section
      title={listing.digital ? t('stock.pageTitle') : t('stock.storeTitle')}
      description={listing.title}
    >
      <Link href="/account/listings" className="text-sm text-primary hover:underline">
        ← {t('stock.back')}
      </Link>
      {instant && codes ? (
        <>
          <dl className="grid grid-cols-3 gap-3 text-center" data-testid="code-stock">
            {CODE_STATUSES.map((s) => (
              <div key={s} className="rounded-md border border-border p-3">
                <dt className="text-xs text-muted-foreground">{t(`codes.status.${s}`)}</dt>
                <dd className="text-2xl font-bold" data-testid={`code-stock-${s}`}>
                  {s === 'AVAILABLE'
                    ? codes.stock.available
                    : s === 'RESERVED'
                      ? codes.stock.reserved
                      : codes.stock.sold}
                </dd>
              </div>
            ))}
          </dl>
          <CodeUploadForm listingId={listing.id} maxLines={config.digital.maxCodesPerUpload} />
          <nav aria-label={t('codes.filter')} className="flex flex-wrap gap-1">
            {[undefined, ...CODE_STATUSES].map((s) => (
              <Link
                key={s ?? 'all'}
                href={{
                  pathname: '/account/listings/[id]/stock',
                  params: { id: listing.id },
                  query: s ? { status: s } : {},
                }}
                aria-current={s === status ? 'page' : undefined}
                className={cn(
                  'rounded-full px-3 py-1 text-sm',
                  s === status
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted hover:bg-muted/70',
                )}
              >
                {s ? t(`codes.status.${s}`) : t('codes.all')}
              </Link>
            ))}
          </nav>
          {codes.items.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">{t('codes.empty')}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border" data-testid="code-list">
              {codes.items.map((code) => (
                <li key={code.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="flex items-center gap-2">
                    <span className="font-mono">••••{code.hint}</span>
                    <Badge tone={TONES[code.status]}>{t(`codes.status.${code.status}`)}</Badge>
                  </span>
                  <span className="flex items-center gap-2 text-xs text-muted-foreground">
                    {code.soldAt
                      ? t('codes.soldAt', { date: dateTime(code.soldAt) })
                      : t('codes.addedAt', { date: dateTime(code.createdAt) })}
                    {code.status === 'AVAILABLE' ? (
                      <DeleteCodeButton listingId={listing.id} codeId={code.id} />
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {codes.nextCursor ? (
            <Link
              href={{
                pathname: '/account/listings/[id]/stock',
                params: { id: listing.id },
                query: { ...(status ? { status } : {}), cursor: codes.nextCursor },
              }}
              className={buttonVariants({ variant: 'outline', className: 'self-center' })}
            >
              {t('codes.more')}
            </Link>
          ) : null}
        </>
      ) : null}
      {!instant && !optioned ? (
        <StockForm
          listingId={listing.id}
          stock={listing.digital ? listing.digital.stock : (listing.storeStock?.count ?? null)}
          max={listing.digital ? config.digital.maxStock : config.stores.stock.max}
          store={!listing.digital}
        />
      ) : null}
      {variants && (variants.axes.length > 0 || optioned) ? (
        <VariantEditor listingId={listing.id} view={variants} />
      ) : null}
    </Section>
  );
}
