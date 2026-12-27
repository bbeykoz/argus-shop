import { getMarketConfig } from '@argus/config';
import { Badge, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { HomeQueues } from '../../../components/home/home-queues';
import { HomeTrends } from '../../../components/home/home-trends';
import { NoAccess } from '../../../components/shell';
import { hasRole } from '../../../lib/staff';
import { staffAccess } from '../../../server/guard';

/**
 * Özet (vitrin 3): bekleyen işler, son 30 günün ölçüleri ve grafikleri (FINANCE), personelin
 * rolleri ve seçili marketin ayarları (salt okunur).
 */
export default async function MarketHome({ params }: PageProps<'/[locale]/[market]'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment);
  if (!access.ok) return <NoAccess />;
  const { staff, market } = access;
  const config = getMarketConfig(market);
  const t = await getTranslations('admin');
  const tc = await getTranslations('common');

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('home.title')}</h1>
        <p className="text-muted-foreground">
          {t('home.welcome', { name: staff.displayName ?? staff.email })}
        </p>
      </div>
      <HomeQueues market={market} />
      {hasRole(staff, 'FINANCE') ? <HomeTrends market={market} /> : null}
      <div className="grid gap-6 xl:grid-cols-2">
        <Card className="grid content-start gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold">{t('home.roles')}</h2>
            <div className="flex flex-wrap gap-1" data-testid="staff-roles">
              {staff.staffRoles.map((role) => (
                <Badge key={role} tone="primary">
                  {t(`roles.${role}`)}
                </Badge>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold">{t('home.markets')}</h2>
            <p className="text-sm">{staff.staffMarkets.map((m) => tc(`market.${m}`)).join(', ')}</p>
          </div>
        </Card>
        <Card>
          <h2 className="mb-4 text-lg font-semibold" data-testid="selected-market">
            {t('home.config', { market: tc(`market.${market}`) })}
          </h2>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <dt className="text-muted-foreground">{t('home.currency')}</dt>
            <dd>{config.currency}</dd>
            <dt className="text-muted-foreground">{t('home.defaultLanguage')}</dt>
            <dd>{tc(`language.${config.defaultLocale}`)}</dd>
            <dt className="text-muted-foreground">{t('home.supportedLanguages')}</dt>
            <dd>{config.supportedLocales.map((l) => tc(`language.${l}`)).join(', ')}</dd>
            <dt className="text-muted-foreground">{t('home.timeZone')}</dt>
            <dd>{config.timeZone}</dd>
          </dl>
        </Card>
      </div>
    </div>
  );
}
