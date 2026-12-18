import { isLegalDocumentType } from '@argus/types';
import { Alert, Badge, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { LegalPublishForm } from '../../../../../components/legal/publish-form';
import { NoAccess } from '../../../../../components/shell';
import { Link } from '../../../../../i18n/navigation';
import { marketSegment } from '../../../../../lib/staff';
import { formatters } from '../../../../../server/format';
import { staffAccess } from '../../../../../server/guard';
import { loadLegalDocument } from '../../../../../server/legal';

/**
 * Yasal metin türü (ADMIN, ADR-0066): güncel sürüm, yeni sürüm formu (güncel metinle dolu,
 * önizlemeli) ve sürüm geçmişi.
 */
export default async function LegalDocumentPage({
  params,
}: PageProps<'/[locale]/[market]/legal/[slug]'>) {
  const { market: segment, slug } = await params;
  const access = await staffAccess(segment, 'ADMIN');
  if (!access.ok) return <NoAccess />;
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadLegalDocument(access.market, slug);
  if (!result.ok) {
    if (result.error.status === 404) notFound();
    return <Alert tone="danger">{result.error.message}</Alert>;
  }
  const document = result.data;
  if (!isLegalDocumentType(document.type)) notFound();

  return (
    <div className="flex flex-col gap-6" data-testid="legal-document">
      <nav className="text-sm">
        <Link
          href={`/${marketSegment(access.market)}/legal`}
          className="text-primary hover:underline"
        >
          {t('admin.legal.back')}
        </Link>
      </nav>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">{t(`legal.types.${document.type}`)}</h1>
        <p className="text-muted-foreground" data-testid="legal-current">
          {document.current
            ? t('admin.legal.current', {
                version: document.current.version,
                date: format.dateTime(document.current.publishedAt),
              })
            : t('admin.legal.none')}
        </p>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t('admin.legal.newVersion')}</h2>
        <LegalPublishForm
          // Yeni sürüm yayımlanınca form güncel metinle yeniden kurulur.
          key={document.current?.version ?? 'none'}
          segment={segment}
          target={{
            type: document.type,
            locales: document.locales,
            defaultLocale: document.defaultLocale,
            reconsentAllowed: document.reconsentAllowed,
          }}
          texts={document.texts}
        />
      </section>

      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t('admin.legal.history')}</h2>
        <ul className="flex flex-col divide-y divide-border text-sm" data-testid="legal-history">
          {document.versions.map((item) => (
            <li key={item.version} className="flex flex-wrap items-center gap-2 py-2">
              <span className="font-mono">{item.version}</span>
              <span className="text-muted-foreground">{format.dateTime(item.publishedAt)}</span>
              <span>{item.locales.map((locale) => t(`common.language.${locale}`)).join(', ')}</span>
              {item.requiresReconsent ? (
                <Badge tone="accent">{t('admin.legal.reconsentBadge')}</Badge>
              ) : null}
              {item.seeded ? <Badge tone="neutral">{t('admin.legal.seeded')}</Badge> : null}
              {item.changeSummary ? (
                <span className="text-muted-foreground">{item.changeSummary}</span>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
