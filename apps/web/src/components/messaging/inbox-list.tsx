import { Avatar, Badge, buttonVariants, cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Link } from '../../i18n/navigation';
import { counterpartName, type ConversationSummary } from '../../lib/messaging';
import { pageContext } from '../../server/context';

/** Geniş ekranda liste ve sohbet pencere yüksekliğini paylaşır; her biri kendi içinde kayar. */
export const PANE = 'lg:h-[calc(100dvh-13rem)] lg:min-h-[32rem]';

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

/** Sohbet listesi: gelen kutusunda ve geniş ekranda açık sohbetin solunda. */
export async function InboxList({
  items,
  nextCursor,
  activeId,
}: {
  readonly items: readonly ConversationSummary[];
  readonly nextCursor: string | null;
  readonly activeId?: string;
}) {
  const [t, { market, date, dateTime }, previews] = await Promise.all([
    getTranslations('web.messages'),
    pageContext(),
    Promise.all(items.map(preview)),
  ]);
  return (
    <div className="flex h-full flex-col gap-3 lg:overflow-y-auto">
      <ul className="flex flex-col divide-y divide-border" data-testid="inbox">
        {items.map((item, index) => {
          const name = counterpartName(item.counterpart) ?? t('deletedUser');
          const active = item.id === activeId;
          return (
            <li key={item.id}>
              <Link
                href={{ pathname: '/messages/[id]', params: { id: item.id } }}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-3 border-l-4 border-transparent px-3 py-3 hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
                  active && 'border-primary bg-muted',
                )}
                data-testid="inbox-item"
              >
                <Avatar name={name} src={item.counterpart.avatarUrl} size={44} decorative />
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-center gap-2">
                    <span className={cn('truncate', item.unread > 0 ? 'font-bold' : 'font-medium')}>
                      {name}
                    </span>
                    {item.market !== market ? <Badge>{t('otherMarket')}</Badge> : null}
                  </div>
                  <span className="truncate text-xs text-muted-foreground">
                    {item.listing?.title ?? t('listingGone')}
                  </span>
                  <span className={cn('truncate text-sm', item.unread > 0 && 'font-semibold')}>
                    {previews[index]}
                  </span>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <time
                    dateTime={item.lastMessageAt}
                    title={dateTime(item.lastMessageAt)}
                    className="text-xs text-muted-foreground"
                  >
                    {date(item.lastMessageAt)}
                  </time>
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
                    className="hidden size-12 rounded-md object-cover sm:block lg:hidden"
                  />
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
      {nextCursor ? (
        <Link
          href={{ pathname: '/messages', query: { cursor: nextCursor } }}
          className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'mx-3 mb-3')}
        >
          {t('more')}
        </Link>
      ) : null}
    </div>
  );
}

/**
 * Mesajlar düzeni (göze çarpanlar 3): geniş ekranda solda liste, sağda sohbet. Telefonda tek
 * bölme: gelen kutusunda liste, sohbet açıkken yalnızca sohbet.
 */
export function MessagesFrame({
  title,
  list,
  open,
  children,
}: {
  readonly title: string;
  readonly list: ReactNode;
  /** Sohbet açık: telefonda liste gizlenir. */
  readonly open: boolean;
  readonly children: ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6">
      <h1 className={cn('text-2xl font-bold', open && 'max-lg:sr-only')}>{title}</h1>
      <div className="grid gap-5 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <aside
          aria-label={title}
          className={cn(
            'overflow-hidden rounded-xl border border-border bg-card',
            PANE,
            open && 'max-lg:hidden',
          )}
        >
          {list}
        </aside>
        <div className={cn('min-w-0', PANE, !open && 'max-lg:hidden')}>{children}</div>
      </div>
    </div>
  );
}
