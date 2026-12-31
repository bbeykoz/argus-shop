import { formatMoney } from '@argus/i18n';
import { buttonVariants } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { FaqList } from '../../../components/info/faq-list';
import { Link } from '../../../i18n/navigation';
import { FAQ_GROUPS, faqJsonLd, type FaqGroup, type FaqId } from '../../../lib/faq';
import { serializeJsonLd } from '../../../lib/listing-seo';
import { pageContext } from '../../../server/context';
import { infoMetadata } from '../../../server/info';

export function generateMetadata(): Promise<Metadata> {
  return infoMetadata('faq');
}

/**
 * Sık sorulan sorular (göze çarpanlar 4, ADR-0127). Süre, oran ve tutarlar market ayarından gelir:
 * panelde değişen değer yanıtta da değişir.
 */
export default async function FaqPage() {
  const t = await getTranslations('info.faq');
  const { config, locale } = await pageContext();
  const { payments } = config;
  const values = {
    approveHours: payments.timers.approveHours.physical,
    shipDays: payments.timers.shipBusinessDays,
    commission: payments.fees.sellerCommissionBps / 10_000,
    minPayout: formatMoney(
      { amountMinor: payments.payouts.minMinor, currency: config.currency },
      locale,
      { trimZeros: true },
    ),
    deleteDays: config.accountDeletionGraceDays,
  };
  const offered = (id: FaqId) => id !== 'cod' || config.cashOnDelivery.enabled;
  const groups: FaqGroup[] = FAQ_GROUPS.map((group) => ({
    id: group.id,
    title: t(`groups.${group.id}`),
    items: [...group.items].filter(offered).map((id) => ({
      id,
      question: t(`items.${id}.q`),
      answer: t(`items.${id}.a`, values),
    })),
  }));

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-10">
      <script
        type="application/ld+json"
        // Kaçışlı JSON: metin betik bloğunu kapatamaz.
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd(groups)) }}
      />
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-extrabold tracking-tight" data-testid="info-title">
          {t('title')}
        </h1>
        <p className="text-muted-foreground">{t('description')}</p>
      </div>
      <FaqList groups={groups} searchLabel={t('search')} emptyText={t('empty')} />
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-muted p-5">
        <p className="font-semibold">{t('more')}</p>
        <Link href="/contact" className={buttonVariants()}>
          {t('ask')}
        </Link>
      </div>
    </div>
  );
}
