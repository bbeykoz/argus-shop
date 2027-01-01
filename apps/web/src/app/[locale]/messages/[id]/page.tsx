import { getMarketConfig } from '@argus/config';
import { getMessages } from '@argus/i18n';
import { listingSlugParam, LOCALES } from '@argus/types';
import { Avatar, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ConversationThread } from '../../../../components/messaging/conversation-thread';
import { InboxList, MessagesFrame } from '../../../../components/messaging/inbox-list';
import { ConversationTools } from '../../../../components/messaging/conversation-tools';
import { serverEnv } from '../../../../env';
import { Link } from '../../../../i18n/navigation';
import { chatFacts, quickTexts } from '../../../../lib/quick-chat';
import { pageContext } from '../../../../server/context';
import { loadPublicListing } from '../../../../server/listings';
import { loadConversation, loadInbox, loadMessages } from '../../../../server/messaging';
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
  const [page, inbox] = await Promise.all([loadMessages(id), loadInbox()]);
  const t = await getTranslations('web.messages');
  const { locale, config } = await pageContext();
  // Diğer marketin ilanı bu marketin API'sinden okunmaz: sorular genel kalır.
  const listing =
    detail.listing && detail.market === config.code
      ? await loadPublicListing(detail.listing.id)
      : null;
  const name = counterpartName(detail.counterpart) ?? t('deletedUser');

  return (
    <MessagesFrame
      title={t('title')}
      open
      list={<InboxList items={inbox.items} nextCursor={inbox.nextCursor} activeId={detail.id} />}
    >
      <div className="flex flex-col gap-4 lg:h-full">
        <Link href="/messages" className="text-sm text-primary hover:underline lg:hidden">
          ← {t('back')}
        </Link>
        <PhishingNotice />
        <Card className="flex flex-wrap items-center gap-3 p-3" data-testid="conversation-header">
          <Avatar name={name} src={detail.counterpart.avatarUrl} size={40} decorative />
          {/* Dar ekranda araçlar alt satıra iner: satıcının adı ve ilan okunur kalır. */}
          <div className="flex min-w-0 flex-1 basis-44 flex-col">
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
          key={detail.id}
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
          facts={listing ? chatFacts(listing) : null}
          quickTexts={quickTexts(LOCALES.map((code) => getMessages(code).web.messages.quick))}
          offerFirst={offerFirst}
        />
      </div>
    </MessagesFrame>
  );
}
