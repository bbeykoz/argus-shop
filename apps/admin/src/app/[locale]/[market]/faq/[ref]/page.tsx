import type { Locale } from '@argus/types';
import { Alert } from '@argus/ui';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { FaqForm } from '../../../../../components/faq/faq-form';
import { RemoveFaq } from '../../../../../components/faq/remove-faq';
import { NoAccess } from '../../../../../components/shell';
import { Link } from '../../../../../i18n/navigation';
import { faqQuestion } from '../../../../../lib/faq';
import { marketSegment } from '../../../../../lib/staff';
import { loadFaq } from '../../../../../server/faq';
import { staffAccess } from '../../../../../server/guard';

/** Soruyu düzenleme (ADMIN, ADR-0153): dillerdeki metin, başlık, gizleme ve silme. */
export default async function FaqItemPage({ params }: PageProps<'/[locale]/[market]/faq/[ref]'>) {
  const { market: segment, ref } = await params;
  const access = await staffAccess(segment, 'ADMIN');
  if (!access.ok) return <NoAccess />;
  const t = await getTranslations('admin.faq');
  const result = await loadFaq(access.market);
  if (!result.ok) return <Alert tone="danger">{result.error.message}</Alert>;
  const { locales, defaultLocale, values, items } = result.data;
  const item = items.find((entry) => entry.ref === ref);
  if (!item) notFound();

  return (
    <div className="flex flex-col gap-6" data-testid="faq-item">
      <nav className="text-sm">
        <Link
          href={`/${marketSegment(access.market)}/faq`}
          className="text-primary hover:underline"
        >
          {t('back')}
        </Link>
      </nav>
      <h1 className="text-2xl font-bold">
        {faqQuestion(item, (await getLocale()) as Locale, defaultLocale)}
      </h1>
      <FaqForm segment={segment} view={{ locales, defaultLocale, values }} item={item} />
      <RemoveFaq segment={segment} id={item.ref} builtIn={item.builtIn} />
    </div>
  );
}
