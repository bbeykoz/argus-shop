'use client';

import { buttonVariants } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link } from '../../i18n/navigation';
import { useNotificationEvents } from './use-notification-events';

/** Üst menüdeki zil: okunmamış sayısı gerçek zamanlı güncellenir. */
export function NotificationBell({ initialUnread }: { readonly initialUnread: number }) {
  const t = useTranslations('notifications.page');
  const [unread, setUnread] = useState(initialUnread);
  useNotificationEvents({
    onNew: (event) => setUnread(event.unread),
    onRead: (event) => setUnread(event.unread),
  });
  return (
    <Link
      href="/notifications"
      className={buttonVariants({
        variant: 'ghost',
        size: 'sm',
        className: 'relative max-md:px-2.5',
      })}
      aria-label={t('bell', { count: unread })}
      data-testid="nav-notifications"
    >
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        width={18}
        height={18}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      </svg>
      {unread > 0 ? (
        <span
          aria-hidden
          className="rounded-full bg-danger px-1.5 text-xs font-bold text-danger-foreground max-md:absolute max-md:-right-1 max-md:-top-1"
          data-testid="nav-notification-unread"
        >
          {unread > 99 ? '99+' : unread}
        </span>
      ) : null}
    </Link>
  );
}
