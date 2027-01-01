import { formatMoney } from '@argus/i18n';
import { Alert, Badge, Button } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { MultiBuyForm } from '../../../../../components/multi-buy/multi-buy-form';
import { MultiBuyStub } from '../../../../../components/multi-buy/multi-buy-stub';
import { Section } from '../../../../../components/page-shell';
import { Link } from '../../../../../i18n/navigation';
import { ruleText, scopeText, type MultiBuyState } from '../../../../../lib/multi-buy';
import { disableMultiBuyAction } from '../../../../../server/actions/multi-buy';
import { pageContext } from '../../../../../server/context';
import { loadMyMultiBuys } from '../../../../../server/multi-buy';
import { requireUser } from '../../../../../server/require-user';
import { loadMyStore } from '../../../../../server/stores';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.multiBuy');
  return { title: t('manage.title'), robots: { index: false } };
}

const TONES: Record<MultiBuyState, 'trust' | 'neutral'> = {
  ACTIVE: 'trust',
  ENDED: 'neutral',
  DISABLED: 'neutral',
};

/** Mağazanın çoklu alım kampanyaları (ADR-0144): açma, satış ve ciro sonucu, kapatma. */
export default async function StoreMultiBuyPage() {
  await requireUser('/account/store/multi-buy');
  const t = await getTranslations('web.multiBuy');
  const { locale, date } = await pageContext();
  const [mine, data] = await Promise.all([loadMyStore(), loadMyMultiBuys()]);
  const open = Boolean(mine?.store && mine.subscriptions.some((s) => s.active) && data?.enabled);
  return (
    <div className="flex flex-col gap-6">
      <Link href="/account/store" className="w-fit text-sm text-muted-foreground hover:underline">
        ‹ {t('manage.back')}
      </Link>
      <Section title={t('manage.title')} description={t('manage.description')}>
        {open && data ? (
          <MultiBuyForm data={data} locale={locale} />
        ) : (
          <Alert tone="info" data-testid="multi-buy-closed">
            {t(data && !data.enabled ? 'manage.off' : 'manage.needPlan')}
          </Alert>
        )}
      </Section>
      {data && data.items.length > 0 ? (
        <Section title={t('manage.list')}>
          <ul className="flex flex-col divide-y divide-border" data-testid="managed-multi-buys">
            {data.items.map((rule) => (
              <li
                key={rule.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4 first:pt-0 last:pb-0"
                data-testid="managed-multi-buy"
                data-state={rule.state}
              >
                <MultiBuyStub rule={rule} />
                <div className="min-w-0 flex-1 basis-60 text-sm">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    {scopeText(t, rule)}
                    <Badge tone={TONES[rule.state]}>{t(`state.${rule.state}`)}</Badge>
                  </p>
                  <p className="text-muted-foreground">
                    {[
                      t('ends', { date: date(rule.endsAt) }),
                      t('manage.sold', { count: rule.sold }),
                      ...(rule.sold > 0
                        ? [
                            t('manage.revenue', { amount: formatMoney(rule.revenue, locale) }),
                            t('manage.given', { amount: formatMoney(rule.given, locale) }),
                          ]
                        : []),
                    ].join(' · ')}
                  </p>
                </div>
                {rule.state === 'ACTIVE' ? (
                  <form action={disableMultiBuyAction.bind(null, rule.id)}>
                    <Button
                      type="submit"
                      size="sm"
                      variant="outline"
                      aria-label={t('manage.disableOf', { rule: ruleText(t, rule) })}
                      data-testid="multi-buy-disable"
                    >
                      {t('manage.disable')}
                    </Button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}
