import { formatMoney } from '@argus/i18n';
import { buttonVariants } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { CouponTicket } from '../../../../components/coupons/coupon-ticket';
import { InviteSteps } from '../../../../components/coupons/invite-steps';
import { Link } from '../../../../i18n/navigation';
import { pageContext } from '../../../../server/context';
import { loadInvite } from '../../../../server/invites';
import { signedInUser } from '../../../../server/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.invites.landing');
  return { title: t('metaTitle'), robots: { index: false } };
}

/**
 * Davet bağlantısının açtığı sayfa (rakip 2, ADR-0120): kimin çağırdığı, kazanılacak kupon ve
 * üyelik düğmesi. Tanınmayan kodda da üyelik yolu açık kalır.
 */
export default async function InvitePage({ params }: PageProps<'/[locale]/invite/[code]'>) {
  const { code } = await params;
  const [invite, me, t] = await Promise.all([
    loadInvite(code),
    signedInUser(),
    getTranslations('web.invites.landing'),
  ]);
  const { locale } = await pageContext();
  if (!invite) {
    return (
      <div
        className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-16 text-center"
        data-testid="invite-unknown"
      >
        <h1 className="text-2xl font-bold">{t('unknownTitle')}</h1>
        <p className="text-muted-foreground">{t('unknownBody')}</p>
        <Link href={me ? '/' : '/register'} className={buttonVariants({ size: 'lg' })}>
          {t(me ? 'home' : 'join')}
        </Link>
      </div>
    );
  }
  const amount = formatMoney(invite.reward, locale, { trimZeros: true });
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:py-14">
      <section
        aria-labelledby="invite-title"
        className="auth-panel flex flex-col gap-7 rounded-3xl p-6 text-white sm:p-10"
        data-testid="invite-page"
      >
        <div className="grid items-center gap-6 md:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="flex flex-col gap-3">
            <h1
              id="invite-title"
              className="text-balance text-3xl font-black leading-tight tracking-tight sm:text-4xl"
            >
              {t('title', { name: invite.inviter })}
            </h1>
            <p className="text-white/80">{t('body', { amount })}</p>
            {me ? (
              <p className="rounded-xl bg-black/30 p-3 text-sm" data-testid="invite-member">
                {t('member')}
              </p>
            ) : (
              <Link
                href={{ pathname: '/register', query: { invite: invite.code } }}
                className="w-fit rounded-full bg-[#c2410c] px-6 py-3 text-base font-bold text-white transition-colors hover:bg-[#9a3412]"
                data-testid="invite-join"
              >
                {t('cta')}
              </Link>
            )}
          </div>
          <div className="text-foreground">
            <CouponTicket
              locale={locale}
              coupon={{
                code: '',
                source: 'PLATFORM',
                amount: invite.reward,
                percentBps: null,
                maxDiscount: null,
                minBasket: invite.minBasket,
                personal: true,
                store: null,
              }}
            >
              <p className="text-xs text-muted-foreground">
                {t('valid', { days: invite.validDays })}
              </p>
            </CouponTicket>
          </div>
        </div>
        <InviteSteps days={invite.delayDays} />
      </section>
    </div>
  );
}
