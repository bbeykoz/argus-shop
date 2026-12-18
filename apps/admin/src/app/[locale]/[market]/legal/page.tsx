import { Alert, Badge, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { marketSegment } from '../../../../lib/staff';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';
import { loadLegal } from '../../../../server/legal';

/**
 * Yasal metinler (ADMIN, ADR-0066): her tür için güncel sürüm ve dillerdeki başlıklar. Yeni
 * sürüm türün sayfasından yayımlanır; yayımlanan sürüm değişmez.
 */
export default async function LegalPage({ params }: PageProps<'/[locale]/[market]/legal'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'ADMIN');
  if (!access.ok) return <NoAccess />;
  const t = await getTranslations();
  const format = await formatters(access.market);
  const view = await loadLegal(access.market);
  if (!view.ok) return <Alert tone="danger">{view.error.message}</Alert>;
  const base = `/${marketSegment(access.market)}/legal`;

  return (
    <div className="flex flex-col gap-6" data-testid="legal-page">
      <div>
        <h1 className="text-2xl font-bold">{t('admin.legal.title')}</h1>
        <p className="text-muted-foreground">{t('admin.legal.body')}</p>
      </div>
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b border-border text-left">
            <tr>
              <th className="p-3">{t('admin.legal.columns.type')}</th>
              <th className="p-3">{t('admin.legal.columns.version')}</th>
              {view.data.locales.map((locale) => (
                <th key={locale} className="p-3">
                  {t(`common.language.${locale}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.data.types.map((item) => (
              <tr
                key={item.type}
                className="border-b border-border last:border-0"
                data-testid={`legal-row-${item.slug}`}
              >
                <td className="p-3">
                  <Link
                    href={`${base}/${item.slug}`}
                    className="font-medium text-primary hover:underline"
                  >
                    {t(`legal.types.${item.type}`)}
                  </Link>
                </td>
                <td className="p-3">
                  {item.current ? (
                    <div className="flex flex-col gap-1">
                      <span className="font-mono">{item.current.version}</span>
                      <span className="text-xs text-muted-foreground">
                        {format.dateTime(item.current.publishedAt)}
                      </span>
                      {item.current.requiresReconsent ? (
                        <Badge tone="accent">{t('admin.legal.reconsentBadge')}</Badge>
                      ) : null}
                    </div>
                  ) : (
                    <span className="text-muted-foreground">{t('admin.legal.none')}</span>
                  )}
                </td>
                {view.data.locales.map((locale) => (
                  <td key={locale} className="p-3">
                    {item.titles[locale] ?? (
                      <span className="text-muted-foreground">
                        {t('admin.legal.fallback', {
                          language: t(`common.language.${view.data.defaultLocale}`),
                        })}
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
