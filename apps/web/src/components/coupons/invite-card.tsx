import { formatMoney } from '@argus/i18n';
import { getTranslations } from 'next-intl/server';
import { serverEnv } from '../../env';
import { getPathname } from '../../i18n/navigation';
import type { MyInvites } from '../../lib/invites';
import { pageContext } from '../../server/context';
import { ShareButton } from '../listing/share-button';
import { InviteSteps } from './invite-steps';

/** Kuponlarım sayfasındaki davet panosu: bağlantı, paylaş düğmesi, adımlar ve kazanılanlar. */
export async function InviteCard({ invites }: { readonly invites: MyInvites | null }) {
  if (!invites?.enabled) return null;
  const t = await getTranslations('web.invites');
  const { market, locale } = await pageContext();
  const reward = formatMoney(invites.reward, locale, { trimZeros: true });
  const minBasket = formatMoney(invites.minBasket, locale, { trimZeros: true });
  const url = `${serverEnv().siteUrls[market]}${getPathname({
    href: { pathname: '/invite/[code]', params: { code: invites.code } },
    locale,
  })}`;
  const stats = [
    ['joined', invites.joined],
    ['waiting', invites.waiting],
    ['rewards', invites.rewards],
  ] as const;
  return (
    <section
      aria-labelledby="invite-title"
      className="auth-panel flex flex-col gap-5 rounded-3xl p-5 text-white sm:p-7"
      data-testid="invite-card"
    >
      <div className="flex flex-col gap-1">
        <h2 id="invite-title" className="text-balance text-2xl font-black leading-tight">
          {t('title', { amount: reward })}
        </h2>
        <p className="text-sm text-white/80">{t('body', { amount: reward, min: minBasket })}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-card p-3 text-foreground">
        <p className="min-w-0 flex-1 text-sm">
          <span className="block text-xs text-muted-foreground">{t('link')}</span>
          <span className="block break-all font-semibold select-all" data-testid="invite-link">
            {url}
          </span>
        </p>
        <ShareButton url={url} title={t('shareTitle', { amount: reward })} />
      </div>
      <InviteSteps days={invites.delayDays} />
      <dl className="grid grid-cols-3 gap-3 border-t border-white/20 pt-4 text-center">
        {stats.map(([key, value]) => (
          <div key={key} className="flex flex-col-reverse justify-end">
            <dt className="text-xs text-white/80">{t(`stats.${key}`)}</dt>
            <dd className="text-2xl font-black tabular-nums" data-testid={`invite-${key}`}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-white/80">{t('rules', { count: invites.monthlyLimit })}</p>
    </section>
  );
}
