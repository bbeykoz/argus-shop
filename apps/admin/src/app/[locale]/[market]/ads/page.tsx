import { formatNumber } from '@argus/i18n';
import { Alert, Badge, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { CampaignForm } from '../../../../components/ads/forms';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { AD_CAMPAIGN_STATUSES, campaignStatusOf, clickRate } from '../../../../lib/ads';
import { pageOf } from '../../../../lib/penalties';
import { marketSegment } from '../../../../lib/staff';
import { loadAdCampaigns, loadAdOptions } from '../../../../server/ads';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';

/**
 * Reklam alanları (ADMIN, ADR-0059): doğrudan satılan kampanyalar ve reklam ağına ayrılmış
 * yerler. Kampanya yalnızca doğrudan yerlere hedeflenir; ağın yerleri burada yönetilmez.
 */
export default async function AdCampaignsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/ads'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'ADMIN');
  if (!access.ok) return <NoAccess />;
  const query = await searchParams;
  const status = campaignStatusOf(query.status);
  const page = pageOf(query.page);
  const t = await getTranslations('admin.ads');
  const tPaging = await getTranslations('admin.appeals');
  const format = await formatters(access.market);
  const [options, result] = await Promise.all([
    loadAdOptions(access.market),
    loadAdCampaigns(access.market, status, page),
  ]);
  const base = `/${marketSegment(access.market)}/ads`;
  const tabs = [null, ...AD_CAMPAIGN_STATUSES] as const;
  const number = (value: number) => formatNumber(value, format.locale);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <p className="text-muted-foreground">{t('body')}</p>
      </div>
      <nav className="flex flex-wrap gap-2" aria-label={t('title')}>
        {tabs.map((s) => (
          <Link
            key={s ?? 'all'}
            href={s ? `${base}?status=${s}` : base}
            aria-current={s === status ? 'page' : undefined}
            className={
              s === status
                ? 'rounded-md bg-primary px-3 py-1 text-sm text-primary-foreground'
                : 'rounded-md border border-border px-3 py-1 text-sm hover:bg-muted'
            }
          >
            {s ? t(`status.${s}`) : t('tabs.all')}
          </Link>
        ))}
      </nav>
      <div className="grid gap-6 lg:grid-cols-[1fr_24rem]">
        <div className="flex flex-col gap-3">
          {!result.ok ? (
            <Alert tone="danger">{result.error.message}</Alert>
          ) : result.data.items.length === 0 ? (
            <Card>
              <p className="text-muted-foreground">{t('empty')}</p>
            </Card>
          ) : (
            <>
              <ul className="flex flex-col gap-3" data-testid="ad-campaigns">
                {result.data.items.map((item) => {
                  const rate = clickRate(item.impressions, item.clicks);
                  return (
                    <li key={item.id}>
                      <Card className="flex flex-col gap-2 p-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`${base}/${item.id}`}
                            className="font-semibold text-primary hover:underline"
                          >
                            {item.name}
                          </Link>
                          <Badge tone={item.status === 'ACTIVE' ? 'trust' : 'neutral'}>
                            {t(`status.${item.status}`)}
                          </Badge>
                        </div>
                        <p className="text-sm">{item.advertiser}</p>
                        <p className="text-sm text-muted-foreground">
                          {[
                            t('period', {
                              start: format.day(item.startDay),
                              end: format.day(item.endDay),
                            }),
                            item.slots.map((slot) => t(`slots.${slot}`)).join(', '),
                            t('totals', {
                              impressions: number(item.impressions),
                              clicks: number(item.clicks),
                            }),
                            rate === null ? null : t('ctr', { value: number(rate) }),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </Card>
                    </li>
                  );
                })}
              </ul>
              {result.data.hasMore ? (
                <Link
                  href={`${base}?${new URLSearchParams({
                    ...(status ? { status } : {}),
                    page: String(page + 1),
                  }).toString()}`}
                  className="text-sm text-primary hover:underline"
                >
                  {tPaging('next')}
                </Link>
              ) : null}
            </>
          )}
        </div>
        <div className="flex flex-col gap-6">
          {options.ok ? (
            <>
              <Card className="flex flex-col gap-2 text-sm" data-testid="ad-network-slots">
                <h2 className="text-lg font-semibold">{t('network.title')}</h2>
                <p className="text-muted-foreground">{t('network.body')}</p>
                {options.data.networkSlots.length > 0 ? (
                  <ul className="list-disc pl-5">
                    {options.data.networkSlots.map((slot) => (
                      <li key={slot}>{t(`slots.${slot}`)}</li>
                    ))}
                  </ul>
                ) : (
                  <p>{t('network.none')}</p>
                )}
              </Card>
              <Card className="flex flex-col gap-3">
                <h2 className="text-lg font-semibold">{t('newTitle')}</h2>
                <CampaignForm market={segment} options={options.data} />
              </Card>
            </>
          ) : (
            <Alert tone="danger">{options.error.message}</Alert>
          )}
        </div>
      </div>
    </div>
  );
}
