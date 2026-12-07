import { decodeId } from '@argus/types';
import { Avatar, Badge, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { api } from '../../../../server/api';
import { pageContext } from '../../../../server/context';

interface PublicProfile {
  readonly id: string;
  readonly displayName: string;
  readonly bio: string | null;
  readonly avatarUrl: string | null;
  readonly type: 'INDIVIDUAL' | 'BUSINESS';
  readonly memberSince: string;
  readonly badges: readonly string[];
  readonly trustScore: number;
}

const loadProfile = cache(async (id: string): Promise<PublicProfile | null> => {
  // Geçersiz kimlik API'ye hiç gitmez (yol ekleme denemelerine karşı).
  if (!decodeId(id)) return null;
  const result = await api<PublicProfile>(`/v1/users/${id}`, { auth: false });
  return result.ok ? result.data : null;
});

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/user/[id]'>): Promise<Metadata> {
  const profile = await loadProfile((await params).id);
  return profile ? { title: profile.displayName } : {};
}

export default async function PublicProfilePage({ params }: PageProps<'/[locale]/user/[id]'>) {
  const profile = await loadProfile((await params).id);
  if (!profile) notFound();
  const t = await getTranslations('web.user');
  const tBadges = await getTranslations('profile.badges');
  const { date } = await pageContext();

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10">
      <Card className="flex flex-col gap-6 sm:flex-row sm:items-center">
        <Avatar name={profile.displayName} src={profile.avatarUrl} size={96} />
        <div className="flex flex-1 flex-col gap-2">
          <h1 className="text-2xl font-bold" data-testid="public-name">
            {profile.displayName}
          </h1>
          {profile.type === 'BUSINESS' ? <Badge tone="primary">{t('business')}</Badge> : null}
          <p className="text-sm text-muted-foreground">
            {t('memberSince', { date: date(profile.memberSince) })}
          </p>
          {profile.bio ? <p className="whitespace-pre-line text-sm">{profile.bio}</p> : null}
        </div>
        <div className="flex flex-col items-center rounded-xl bg-trust-muted px-6 py-4">
          <p className="text-3xl font-bold text-trust">{profile.trustScore}</p>
          <p className="text-xs font-medium">{t('trustScore')}</p>
        </div>
      </Card>
      <Card className="flex flex-col gap-3">
        <h2 className="font-semibold">{t('badges')}</h2>
        <ul className="flex flex-wrap gap-2" data-testid="public-badges">
          {profile.badges.map((badge) => (
            <li key={badge}>
              <Badge tone={badge === 'newMember' ? 'accent' : 'trust'}>{tBadges(badge)}</Badge>
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">{t('statsSoon')}</p>
      </Card>
    </div>
  );
}
