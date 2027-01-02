import { Alert, buttonVariants } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { FaqList } from '../../../components/info/faq-list';
import { Link } from '../../../i18n/navigation';
import { faqJsonLd, type FaqGroup } from '../../../lib/faq';
import { serializeJsonLd } from '../../../lib/listing-seo';
import { infoMetadata, loadFaq } from '../../../server/info';

export function generateMetadata(): Promise<Metadata> {
  return infoMetadata('faq');
}

/**
 * Sık sorulan sorular (ADR-0127, ADR-0153). Liste panelden yönetilir; süre, oran ve tutarlar market
 * ayarından gelir: panelde değişen değer yanıtta da değişir.
 */
export default async function FaqPage() {
  const t = await getTranslations('info.faq');
  const tErrors = await getTranslations('common.errors');
  const topics = await loadFaq();
  const groups: FaqGroup[] = (topics ?? []).map(({ id, items }) => ({
    id,
    title: t(`groups.${id}`),
    items,
  }));

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-10">
      {topics ? (
        <script
          type="application/ld+json"
          // Kaçışlı JSON: metin betik bloğunu kapatamaz.
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd(groups)) }}
        />
      ) : null}
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-extrabold tracking-tight" data-testid="info-title">
          {t('title')}
        </h1>
        <p className="text-muted-foreground">{t('description')}</p>
      </div>
      {topics ? (
        <FaqList groups={groups} searchLabel={t('search')} emptyText={t('empty')} />
      ) : (
        <Alert tone="danger">{tErrors('unavailable')}</Alert>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-muted p-5">
        <p className="font-semibold">{t('more')}</p>
        <Link href="/contact" className={buttonVariants()}>
          {t('ask')}
        </Link>
      </div>
    </div>
  );
}
