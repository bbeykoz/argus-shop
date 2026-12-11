import { Alert, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Section } from '../../../components/page-shell';
import { PhishingReportForm } from '../../../components/safety-forms';
import { api } from '../../../server/api';

interface OfficialDomains {
  readonly domains: readonly { readonly domain: string; readonly market: string }[];
}

const RULES = ['noLink', 'addressBar', 'offPlatform', 'codes'] as const;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('safety.page');
  return { title: t('title'), description: t('description') };
}

/**
 * Güvenli alışveriş (Faz 7f, ADR-0049): resmî alan adları (API `OFFICIAL_DOMAINS`), korunma
 * kuralları ve giriş gerektirmeyen sahte site bildirimi. Uyarı bantları bu sayfaya bağlanır.
 */
export default async function SafeShoppingPage() {
  const t = await getTranslations('safety.page');
  const official = await api<OfficialDomains>('/v1/safety/official-domains', { auth: false });

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <p className="text-muted-foreground">{t('description')}</p>
      </div>
      <Section title={t('officialTitle')} description={t('officialBody')}>
        {official.ok ? (
          <ul className="flex flex-col gap-2" data-testid="official-domains">
            {official.data.domains.map((entry) => (
              <li
                key={entry.domain}
                className="flex flex-wrap items-baseline justify-between gap-2 rounded-md border border-border px-3 py-2"
              >
                <span className="font-mono text-base font-semibold">{entry.domain}</span>
                <span className="text-sm text-muted-foreground">
                  {t('market', { market: entry.market })}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <Alert tone="danger">{official.error.message}</Alert>
        )}
      </Section>
      <Section title={t('rulesTitle')}>
        <ul className="flex list-disc flex-col gap-2 pl-5 text-sm">
          {RULES.map((rule) => (
            <li key={rule}>{t(`rules.${rule}`)}</li>
          ))}
        </ul>
      </Section>
      <Card className="flex flex-col gap-4" id="report">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold">{t('reportTitle')}</h2>
          <p className="text-sm text-muted-foreground">{t('reportBody')}</p>
        </div>
        <PhishingReportForm />
      </Card>
    </div>
  );
}
