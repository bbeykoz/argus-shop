import { Avatar, Badge, buttonVariants, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { CategoryIcon } from '../../../components/world/category-icon';
import { Link } from '../../../i18n/navigation';
import { counterpartName, type ConversationSummary } from '../../../lib/messaging';
import { pageContext } from '../../../server/context';
import { loadInbox } from '../../../server/messaging';
import { requireUser } from '../../../server/require-user';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.messages');
  return { title: t('title'), robots: { index: false } };
}

async function preview(item: ConversationSummary) {
  const t = await getTranslations('web.messages');
  const text =
    item.lastKind === 'PHOTO'
      ? t('photo')
      : item.lastKind === 'OFFER'
        ? t('offer')
        : item.lastKind === 'SYSTEM'
          ? t('offerUpdate')
          : item.lastPreview || t('redacted');
  return `${item.lastFromMe ? t('you') : ''}${text}`;
}

/** Gelen kutusu (Faz 4d): bütün marketlerdeki sohbetler, son iletiye göre. */
export default async function MessagesPage({ searchParams }: PageProps<'/[locale]/messages'>) {
  await requireUser('/messages');
  const t = await getTranslations('web.messages');
  const tSafety = await getTranslations('safety.page');
  const { market, dateTime } = await pageContext();
  const cursor = (await searchParams)['cursor'];
  const inbox = await loadInbox(typeof cursor === 'string' ? cursor : undefined);
  const previews = await Promise.all(inbox.items.map(preview));

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4 px-4 py-8">
      <h1 className="text-2xl font-bold">{t('title')}</h1>
      {inbox.items.length === 0 ? (
        <Card
          className="flex flex-col items-center gap-4 px-6 py-14 text-center"
          data-testid="inbox-empty"
        >
          <CategoryIcon icon="mail" tint="#2563eb" className="size-20 rounded-3xl" />
          <div className="flex flex-col gap-1">
            <p className="text-xl font-bold">{t('empty')}</p>
            <p className="max-w-sm text-sm text-muted-foreground">{t('emptyHint')}</p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Link href="/search" className={buttonVariants({})}>
              {t('browse')}
            </Link>
            <Link href="/safe-shopping" className={buttonVariants({ variant: 'outline' })}>
              {tSafety('title')}
            </Link>
          </div>
        </Card>
      ) : (
        <ul
          className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card"
          data-testid="inbox"
        >
          {inbox.items.map((item, index) => (
            <li key={item.id}>
              <Link
                href={{ pathname: '/messages/[id]', params: { id: item.id } }}
                className="flex items-center gap-3 px-4 py-3 hover:bg-muted"
                data-testid="inbox-item"
              >
                <Avatar
                  name={counterpartName(item.counterpart) ?? t('deletedUser')}
                  src={item.counterpart.avatarUrl}
                  size={44}
                  decorative
                />
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-center gap-2">
                    <span
                      className={item.unread > 0 ? 'truncate font-bold' : 'truncate font-medium'}
                    >
                      {counterpartName(item.counterpart) ?? t('deletedUser')}
                    </span>
                    {item.market !== market ? <Badge>{t('otherMarket')}</Badge> : null}
                  </div>
                  <span className="truncate text-xs text-muted-foreground">
                    {item.listing?.title ?? t('listingGone')}
                  </span>
                  <span className="truncate text-sm">{previews[index]}</span>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className="text-xs text-muted-foreground">
                    {dateTime(item.lastMessageAt)}
                  </span>
                  {item.unread > 0 ? (
                    <Badge tone="primary" data-testid="inbox-unread">
                      {t('unread', { count: item.unread })}
                    </Badge>
                  ) : null}
                </div>
                {item.listing?.cover ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.listing.cover}
                    alt=""
                    width={48}
                    height={48}
                    loading="lazy"
                    decoding="async"
                    className="hidden h-12 w-12 rounded-md object-cover sm:block"
                  />
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {inbox.nextCursor ? (
        <Link
          href={{ pathname: '/messages', query: { cursor: inbox.nextCursor } }}
          className={buttonVariants({ variant: 'outline' })}
        >
          {t('more')}
        </Link>
      ) : null}
    </div>
  );
}
