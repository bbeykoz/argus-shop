import { formatMoney } from '@argus/i18n';
import { Alert, Badge } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { randomUUID } from 'node:crypto';
import { PromoteForm } from '../../../../../../components/listing/promote-form';
import { Section } from '../../../../../../components/page-shell';
import { Link } from '../../../../../../i18n/navigation';
import type { PromotionStatus } from '../../../../../../lib/promotions';
import { pageContext } from '../../../../../../server/context';
import { loadPromotionOptions } from '../../../../../../server/promotions';
import { requireUser } from '../../../../../../server/require-user';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.promote');
  return { title: t('title'), robots: { index: false } };
}

const TONES = { PENDING: 'accent', PAID: 'trust', FAILED: 'neutral' } as const;
const RESULTS: Readonly<Record<string, PromotionStatus>> = {
  paid: 'PAID',
  pending: 'PENDING',
  failed: 'FAILED',
};
const RESULT_TONES = { PAID: 'success', PENDING: 'info', FAILED: 'warning' } as const;
const RESULT_KEYS = { PAID: 'paid', PENDING: 'pending', FAILED: 'failed' } as const;

/**
 * İlanı öne çıkarma (Faz 8e, ADR-0056): ürün ve süre seçimi, kart veya cüzdanla ödeme, ilandaki
 * süren dopingler ve son alımlar. Kartla ödemeden dönüşte son alımın durumu görünür.
 */
export default async function PromoteListingPage({
  params,
  searchParams,
}: PageProps<'/[locale]/account/listings/[id]/promote'>) {
  const { id } = await params;
  await requireUser({ pathname: '/account/listings/[id]/promote', params: { id } });
  const options = await loadPromotionOptions(id);
  if (!options) notFound();
  const query = await searchParams;
  const t = await getTranslations('web.promote');
  const tKinds = await getTranslations('listing.promotions.kinds');
  const { locale, config, dateTime } = await pageContext();
  const result = typeof query.promoted === 'string' ? RESULTS[query.promoted] : undefined;

  return (
    <Section title={t('title')} description={options.listing.title}>
      <Link href="/account/listings" className="text-sm text-primary hover:underline">
        ← {t('back')}
      </Link>
      {result ? (
        <Alert tone={RESULT_TONES[result]} data-testid="promote-result">
          {t(RESULT_KEYS[result])}
        </Alert>
      ) : null}
      <p className="text-sm text-muted-foreground">{t('description')}</p>
      {options.purchasable ? (
        <PromoteForm
          // Her çizimde yeni anahtar: başarılı alımdan sonra yeni alım yeni anahtarla gider.
          key={options.purchases[0]?.id ?? 'new'}
          listingId={options.listing.id}
          products={options.products}
          wallet={options.wallet}
          credit={options.credit}
          locale={locale}
          timeZone={config.timeZone}
          idempotencyKey={randomUUID()}
        />
      ) : (
        <Alert tone="info" data-testid="promote-not-active">
          {t('notActive')}
        </Alert>
      )}

      <section aria-labelledby="promote-history" className="flex flex-col gap-2">
        <h2 id="promote-history" className="font-semibold">
          {t('history')}
        </h2>
        {options.purchases.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('historyEmpty')}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border" data-testid="promote-history">
            {options.purchases.map((purchase) => (
              <li
                key={purchase.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                data-testid="promote-purchase"
                data-status={purchase.status}
              >
                <span className="flex flex-col">
                  <span className="font-medium">
                    {purchase.items
                      .map((item) =>
                        t('item', { product: tKinds(`${item.kind}.name`), days: item.days }),
                      )
                      .join(', ')}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {dateTime(purchase.createdAt)} · {t(`method.${purchase.method}`)}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="font-semibold">{formatMoney(purchase.amount, locale)}</span>
                  <Badge tone={TONES[purchase.status]}>{t(`status.${purchase.status}`)}</Badge>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Section>
  );
}
