import { Badge, buttonVariants } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { AvatarForm, ProfileForm } from '../../../components/account-forms';
import { AccountOverview } from '../../../components/account-overview';
import { Section } from '../../../components/page-shell';
import { Link } from '../../../i18n/navigation';
import { pageContext } from '../../../server/context';
import { requireUser } from '../../../server/require-user';

export default async function ProfilePage() {
  const me = await requireUser('/account');
  const t = await getTranslations('web.profile');
  const tBadges = await getTranslations('profile.badges');
  const { date, locale } = await pageContext();
  const name = me.displayName ?? me.email;
  return (
    <>
      <AccountOverview
        name={name}
        avatarUrl={me.avatarUrl}
        trustScore={me.trustScore}
        memberSince={t('memberSince', { date: date(me.createdAt) })}
        locale={locale}
      />
      <Section title={t('trustScore')} description={t('trustHint')}>
        <div className="flex flex-wrap items-center gap-6">
          <p className="text-4xl font-bold text-trust" data-testid="trust-score">
            {me.trustScore}
          </p>
          <div className="flex flex-col gap-2">
            <p className="text-sm text-muted-foreground">
              {t('memberSince', { date: date(me.createdAt) })} ·{' '}
              {t('level', { level: me.kycLevel })}
            </p>
            <ul aria-label={t('badges')} className="flex flex-wrap gap-2">
              {me.badges.length === 0 ? (
                <li className="text-sm text-muted-foreground">{t('noBadges')}</li>
              ) : (
                me.badges.map((badge) => (
                  <li key={badge}>
                    <Badge tone={badge === 'newMember' ? 'accent' : 'trust'}>
                      {tBadges(badge)}
                    </Badge>
                  </li>
                ))
              )}
            </ul>
          </div>
          <Link
            href={{ pathname: '/user/[id]', params: { id: me.id } }}
            className={buttonVariants({ variant: 'outline', size: 'sm', className: 'ml-auto' })}
          >
            {t('viewPublic')}
          </Link>
        </div>
      </Section>
      <Section title={t('avatarTitle')}>
        <AvatarForm name={name} avatarUrl={me.avatarUrl} />
      </Section>
      <Section title={t('title')}>
        <ProfileForm
          displayName={me.displayName ?? ''}
          bio={me.bio ?? ''}
          locale={me.locale}
          showOnlineStatus={me.showOnlineStatus}
        />
      </Section>
    </>
  );
}
