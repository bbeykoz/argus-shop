import { formatNumber } from '@argus/i18n';
import { Alert, Badge, Card } from '@argus/ui';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ActionButton } from '../../../../../components/action-button';
import { CampaignForm, CreativeForm } from '../../../../../components/ads/forms';
import { NoAccess } from '../../../../../components/shell';
import { Link } from '../../../../../i18n/navigation';
import { clickRate, isCampaignOf } from '../../../../../lib/ads';
import { marketSegment } from '../../../../../lib/staff';
import { loadAdCampaign, loadAdOptions, loadAdStats } from '../../../../../server/ads';
import { removeCreativeAction, setCampaignStatusAction } from '../../../../../server/actions/ads';
import { formatters } from '../../../../../server/format';
import { staffAccess } from '../../../../../server/guard';

/**
 * Kampanya (ADMIN, ADR-0059): bilgiler, durum, görseller (her yerin biçiminde en az bir görsel
 * olmadan yayına alınamaz) ve günlük gösterim/tıklama. Arşivlenen kampanya salt okunur.
 */
export default async function AdCampaignPage({ params }: PageProps<'/[locale]/[market]/ads/[id]'>) {
  const { market: segment, id } = await params;
  const access = await staffAccess(segment, 'ADMIN');
  if (!access.ok) return <NoAccess />;
  if (!isCampaignOf(id, access.market)) notFound();
  const t = await getTranslations('admin.ads');
  const format = await formatters(access.market);
  const [result, options, stats] = await Promise.all([
    loadAdCampaign(access.market, id),
    loadAdOptions(access.market),
    loadAdStats(access.market, id),
  ]);
  if (!result.ok) {
    if (result.error.status === 404) notFound();
    return <Alert tone="danger">{result.error.message}</Alert>;
  }
  const c = result.data;
  const number = (value: number) => formatNumber(value, format.locale);
  const rate = clickRate(c.impressions, c.clicks);
  const archived = c.status === 'ARCHIVED';
  const status = (next: 'ACTIVE' | 'PAUSED' | 'ARCHIVED') =>
    setCampaignStatusAction.bind(null, segment, c.id, next);
  const formatName = (name: (typeof c.missingFormats)[number]) => t(`formats.${name}`);

  return (
    <div className="flex flex-col gap-6" data-testid="ad-campaign">
      <div className="flex flex-col gap-1">
        <Link
          href={`/${marketSegment(access.market)}/ads`}
          className="text-sm text-primary hover:underline"
        >
          {t('back')}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold">{c.name}</h1>
          <Badge tone={c.status === 'ACTIVE' ? 'trust' : 'neutral'}>
            {t(`status.${c.status}`)}
          </Badge>
        </div>
        <p className="text-sm">
          {[
            c.advertiser,
            c.payer ? t('payer', { payer: c.payer }) : null,
            c.contractRef ? t('contract', { ref: c.contractRef }) : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <p className="text-sm text-muted-foreground">
          {[
            t('period', { start: format.day(c.startDay), end: format.day(c.endDay) }),
            t('totals', { impressions: number(c.impressions), clicks: number(c.clicks) }),
            rate === null ? null : t('ctr', { value: number(rate) }),
            c.impressionCap ? t('cap', { cap: number(c.impressionCap) }) : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>

      {!archived ? (
        <div className="flex flex-wrap gap-3" data-testid="ad-status-actions">
          {c.status === 'ACTIVE' ? (
            <ActionButton action={status('PAUSED')} label={t('pause')} variant="outline" />
          ) : (
            <ActionButton
              action={status('ACTIVE')}
              label={t('activate')}
              hint={c.missingFormats.length > 0 ? t('activateHint') : undefined}
            />
          )}
          <ActionButton
            action={status('ARCHIVED')}
            label={t('archive')}
            variant="outline"
            hint={t('archiveHint')}
          />
        </div>
      ) : (
        <Alert tone="info">{t('archived')}</Alert>
      )}
      {c.missingFormats.length > 0 && !archived ? (
        <Alert tone="warning" data-testid="ad-missing-formats">
          {t('missing', { formats: c.missingFormats.map(formatName).join(', ') })}
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_24rem]">
        <div className="flex flex-col gap-6">
          <Card className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">{t('creativesTitle')}</h2>
            {c.creatives.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('creativesEmpty')}</p>
            ) : (
              <ul className="flex flex-col gap-4" data-testid="ad-creatives">
                {c.creatives.map((creative) => (
                  <li key={creative.id} className="flex flex-col gap-2 border-t border-border pt-3">
                    {/* Görsel CDN'den, kendi boyutunda: next/image dönüşümü gerekmez. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={creative.url}
                      alt={creative.alt}
                      width={creative.width}
                      height={creative.height}
                      className="h-auto max-h-48 w-auto max-w-full rounded border border-border object-contain"
                    />
                    <p className="text-sm">
                      {[
                        t('formatLabel', {
                          name: formatName(creative.format),
                          width: creative.width,
                          height: creative.height,
                        }),
                        creative.locale ? creative.locale.toUpperCase() : t('creative.localeAll'),
                      ].join(' · ')}
                    </p>
                    <p className="text-sm break-all text-muted-foreground">{creative.targetUrl}</p>
                    {!archived ? (
                      <ActionButton
                        action={removeCreativeAction.bind(null, segment, c.id, creative.id)}
                        label={t('creative.remove')}
                        variant="outline"
                        size="sm"
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">{t('stats.title')}</h2>
            {!stats.ok ? (
              <Alert tone="danger">{stats.error.message}</Alert>
            ) : stats.data.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('stats.empty')}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm" data-testid="ad-stats">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th scope="col" className="py-1 pr-4 font-medium">
                        {t('stats.day')}
                      </th>
                      <th scope="col" className="py-1 pr-4 font-medium">
                        {t('stats.slot')}
                      </th>
                      <th scope="col" className="py-1 pr-4 text-right font-medium">
                        {t('stats.impressions')}
                      </th>
                      <th scope="col" className="py-1 pr-4 text-right font-medium">
                        {t('stats.clicks')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.data.items.map((row) => (
                      <tr key={`${row.day}-${row.slot}`} className="border-t border-border">
                        <th scope="row" className="py-1 pr-4 text-left font-normal">
                          {format.day(row.day)}
                        </th>
                        <td className="py-1 pr-4">{t(`slots.${row.slot}`)}</td>
                        <td className="py-1 pr-4 text-right tabular-nums">
                          {number(row.impressions)}
                        </td>
                        <td className="py-1 pr-4 text-right tabular-nums">{number(row.clicks)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
        {options.ok && !archived ? (
          <div className="flex flex-col gap-6">
            <Card className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold">{t('creative.title')}</h2>
              <CreativeForm market={segment} campaignId={c.id} options={options.data} />
            </Card>
            <Card className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold">{t('editTitle')}</h2>
              <CampaignForm market={segment} options={options.data} campaign={c} />
            </Card>
          </div>
        ) : null}
      </div>
    </div>
  );
}
