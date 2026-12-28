import { buttonVariants } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { InviteCard } from '../../../../components/coupons/invite-card';
import { CouponCopy } from '../../../../components/coupons/coupon-copy';
import { CouponTicket } from '../../../../components/coupons/coupon-ticket';
import { Section } from '../../../../components/page-shell';
import { Link } from '../../../../i18n/navigation';
import { loadMyCoupons } from '../../../../server/coupons';
import { loadMyInvites } from '../../../../server/invites';
import { pageContext } from '../../../../server/context';
import { requireUser } from '../../../../server/require-user';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.coupons');
  return { title: t('mine.title'), robots: { index: false } };
}

/** Kuponlarım (rakip 2): kişiye özel, Argus'un ve takip edilen mağazaların kuponları. */
export default async function MyCouponsPage() {
  await requireUser('/account/coupons');
  const t = await getTranslations('web.coupons');
  const { locale, date } = await pageContext();
  const [coupons, invites] = await Promise.all([loadMyCoupons(), loadMyInvites()]);
  return (
    <div className="flex flex-col gap-6">
      <InviteCard invites={invites} />
      <Section title={t('mine.title')} description={t('mine.description')}>
        {coupons.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center text-sm">
            <p className="text-muted-foreground" data-testid="no-coupons">
              {t('mine.empty')}
            </p>
            <Link
              href="/account/followed-stores"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              {t('mine.followed')}
            </Link>
          </div>
        ) : (
          <ul className="grid gap-4 xl:grid-cols-2" data-testid="my-coupons">
            {coupons.map((coupon) => (
              <li key={coupon.code}>
                <CouponTicket coupon={coupon} locale={locale} ends={date(coupon.endsAt)}>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <CouponCopy code={coupon.code} />
                    {coupon.store ? (
                      <Link
                        href={{ pathname: '/store/[slug]', params: { slug: coupon.store.slug } }}
                        className="text-sm font-medium text-primary hover:underline"
                      >
                        {t('mine.visit')}
                      </Link>
                    ) : null}
                  </div>
                </CouponTicket>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
