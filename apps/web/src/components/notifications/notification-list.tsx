'use client';

import { formatDateTime, formatMoney } from '@argus/i18n';
import type { Currency, Locale } from '@argus/types';
import { Button, cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { Link } from '../../i18n/navigation';
import {
  mergeNotifications,
  notificationHref,
  type NotificationView,
} from '../../lib/notifications';
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
  olderNotificationsAction,
} from '../../server/actions/notifications';
import { useNotificationEvents } from './use-notification-events';

export interface NotificationListProps {
  readonly initial: readonly NotificationView[];
  readonly nextBefore: string | null;
  readonly unread: number;
  readonly locale: Locale;
  readonly timeZone: string;
}

/** Zil listesi: yeni bildirim canlı eklenir; tıklanınca okundu olur ve hedefe gidilir. */
export function NotificationList(props: NotificationListProps) {
  const t = useTranslations('notifications');
  const [items, setItems] = useState<NotificationView[]>([...props.initial]);
  const [before, setBefore] = useState(props.nextBefore);
  const [unread, setUnread] = useState(props.unread);
  const [pending, startTransition] = useTransition();

  useNotificationEvents({
    onNew: (event) => {
      setItems((current) => mergeNotifications(current, [event.notification]));
      setUnread(event.unread);
    },
    onRead: (event) => setUnread(event.unread),
  });

  const text = (item: NotificationView) => {
    const amount = item.amount
      ? formatMoney(
          { amountMinor: item.amount.amountMinor, currency: item.amount.currency as Currency },
          props.locale,
        )
      : undefined;
    const values = { ...item.values, ...(amount ? { amount } : {}) };
    return {
      // Tür API'den gelir; bilinmeyen tür API'de süzülür.
      title: t(`types.${item.type}.title` as 'types.priceDrop.title'),
      body: t(`types.${item.type}.body` as 'types.priceDrop.body', values as { count: number }),
    };
  };

  const markRead = (item: NotificationView) => {
    if (item.readAt) return;
    const now = new Date().toISOString();
    setItems((current) => current.map((n) => (n.id === item.id ? { ...n, readAt: now } : n)));
    setUnread((count) => Math.max(0, count - 1));
    void markNotificationReadAction(item.id);
  };

  const markAll = () =>
    startTransition(async () => {
      const result = await markAllNotificationsReadAction();
      if (result.status !== 'success') return;
      const now = new Date().toISOString();
      setItems((current) => current.map((n) => (n.readAt ? n : { ...n, readAt: now })));
      setUnread(0);
    });

  const loadOlder = () =>
    startTransition(async () => {
      if (!before) return;
      const page = await olderNotificationsAction(before);
      setItems((current) => mergeNotifications(current, page.items));
      setBefore(page.nextBefore);
    });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/account/notifications" className="text-sm font-medium text-primary underline">
          {t('page.settings')}
        </Link>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending || unread === 0}
          onClick={markAll}
          data-testid="notifications-read-all"
        >
          {t('page.markAllRead')}
        </Button>
      </div>
      {items.length === 0 ? (
        <p
          className="py-8 text-center text-sm text-muted-foreground"
          data-testid="notifications-empty"
        >
          {t('page.empty')}
        </p>
      ) : (
        <ul
          className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card"
          data-testid="notifications"
        >
          {items.map((item) => {
            const { title, body } = text(item);
            return (
              <li key={item.id}>
                <Link
                  href={notificationHref(item.target)}
                  onClick={() => markRead(item)}
                  className={cn(
                    'flex items-start gap-3 px-4 py-3 hover:bg-muted',
                    !item.readAt && 'bg-primary/5',
                  )}
                  data-testid="notification"
                  data-type={item.type}
                >
                  <span
                    aria-hidden
                    className={cn(
                      'mt-1.5 size-2 shrink-0 rounded-full',
                      item.readAt ? 'bg-transparent' : 'bg-primary',
                    )}
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm font-semibold">
                      {title}
                      {!item.readAt ? <span className="sr-only"> ({t('page.unread')})</span> : null}
                    </span>
                    <span className="text-sm text-foreground">{body}</span>
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(new Date(item.createdAt), props.locale, props.timeZone)}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {before ? (
        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={loadOlder}>
          {t('page.more')}
        </Button>
      ) : null}
    </div>
  );
}
