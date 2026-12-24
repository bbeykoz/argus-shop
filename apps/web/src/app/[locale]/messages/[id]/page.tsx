import { getMarketConfig } from '@argus/config';
import { listingSlugParam } from '@argus/types';
import { Avatar, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ConversationThread } from '../../../../components/messaging/conversation-thread';
import { ConversationTools } from '../../../../components/messaging/conversation-tools';
import { serverEnv } from '../../../../env';
import { Link } from '../../../../i18n/navigation';
import { pageContext } from '../../../../server/context';
import { loadConversation, loadMessages } from '../../../../server/messaging';
import { requireUser } from '../../../../server/require-user';
import { blocked } from '../../../../server/standing';
import { StandingNote } from '../../../../components/standing';
import { counterpartName } from '../../../../lib/messaging';
import { PhishingNotice } from '../../../../components/phishing-notice';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.messages');
  return { title: t('title'), robots: { index: false } };
}

/** Sohbet ekranı (Faz 4d): ilan, karşı taraf, iletiler; canlı kanal istemci tarafında. */
export default async function ConversationPage({
  params,
  searchParams,
}: PageProps<'/[locale]/messages/[id]'>) {
  const { id } = await params;
  const offerFirst = (await searchParams).offer === '1';
  await requireUser({ pathname: '/messages/[id]', params: { id } });
  const detail = await loadConversation(id);
  if (!detail) notFound();
  const page = await loadMessages(id);
  const t = await getTranslations('web.messages');
  const { locale, config } = await pageContext();
  const name = counterpartName(detail.counterpart) ?? t('deletedUser');

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-6">
      <Link href="/messages" className="text-sm text-primary hover:underline">
        ← {t('back')}
      </Link>
      <PhishingNotice />
      <Card className="flex flex-wrap items-center gap-3 p-3" data-testid="conversation-header">
        <Avatar name={name} src={detail.counterpart.avatarUrl} size={40} decorative />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-semibold">{name}</span>
          {detail.listing ? (
            <Link
              href={{
                pathname: '/listing/[slug]',
                params: { slug: listingSlugParam(detail.listing.slug, detail.listing.id) },
              }}
              className="truncate text-sm text-primary hover:underline"
            >
              {detail.listing.title}
            </Link>
          ) : (
            <span className="text-sm text-muted-foreground">{t('listingGone')}</span>
          )}
        </div>
        {detail.counterpart.available ? (
          <ConversationTools
            conversationId={detail.id}
            counterpartId={detail.counterpart.id}
            blockedByMe={detail.blockedByMe}
          />
        ) : null}
      </Card>
      <ConversationThread
        detail={detail}
        initial={page.items}
        nextBefore={page.nextBefore}
        locale={locale}
        timeZone={config.timeZone}
        closedNote={
          (await blocked('message')) ? <StandingNote testId="message-closed" /> : undefined
        }
        currency={getMarketConfig(detail.market).currency}
        platformHosts={[...serverEnv().marketHosts.keys()]}
        offerFirst={offerFirst}
      />
    </div>
  );
}
