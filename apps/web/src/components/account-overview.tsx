import { formatPrice } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { Avatar, Badge, buttonVariants, Card, cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Link } from '../i18n/navigation';
import type { FavoriteList } from '../lib/listing-api';
import { statusTone } from '../lib/orders';
import { api } from '../server/api';
import { loadUnread } from '../server/messaging';
import { loadOrders, loadWaitingOrders } from '../server/orders';
import { loadWallet } from '../server/wallet';
import { OrderThumb } from './orders/order-thumb';
import { CategoryIcon } from './world/category-icon';

/** Özetteki son sipariş sayısı. */
const RECENT = 3;

function Tile({
  icon,
  tint,
  label,
  value,
  children,
}: {
  readonly icon: string;
  readonly tint: string;
  readonly label: string;
  readonly value: string;
  /** Karonun bağlantısı; `label` ile aynı metni taşır. */
  readonly children: (content: ReactNode, className: string) => ReactNode;
}) {
  return children(
    <>
      <CategoryIcon icon={icon} tint={tint} />
      <span className="flex min-w-0 flex-col">
        <span className="whitespace-nowrap text-base font-black tabular-nums leading-tight sm:text-lg">
          {value}
        </span>
        <span className="text-xs text-muted-foreground">{label}</span>
      </span>
    </>,
    'flex h-full items-center gap-3 max-sm:flex-col max-sm:items-start max-sm:gap-2 rounded-2xl border border-border bg-card p-3 transition hover:border-primary hover:shadow-lg motion-safe:hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
  );
}

/**
 * Hesap özeti (görsel 3): kimlik, güven puanı, okunmamış mesajlar, sıra bekleyen siparişler,
 * favoriler, bakiye ve son siparişler. Alınamayan sayı yerine çizgi gösterilir.
 */
export async function AccountOverview({
  name,
  avatarUrl,
  trustScore,
  memberSince,
  locale,
}: {
  readonly name: string;
  readonly avatarUrl: string | null;
  readonly trustScore: number;
  readonly memberSince: string;
  readonly locale: Locale;
}) {
  const [t, tOrders, unread, bought, waiting, lists, wallet] = await Promise.all([
    getTranslations('web.account.overview'),
    getTranslations('web.orders'),
    loadUnread(),
    loadOrders('buyer'),
    loadWaitingOrders(),
    api<{ items: FavoriteList[]; unlisted: number }>('/v1/me/favorite-lists'),
    loadWallet(),
  ]);
  const favorites = lists.ok
    ? String(lists.data.items.reduce((sum, list) => sum + list.count, lists.data.unlisted))
    : '–';
  const recent = bought.items.slice(0, RECENT);
  return (
    <section className="flex flex-col gap-4" data-testid="account-overview">
      <Card className="flex flex-wrap items-center gap-4">
        <Avatar name={name} src={avatarUrl} size={64} decorative />
        <div className="flex min-w-0 flex-1 basis-40 flex-col">
          <h2 className="text-xl font-black [overflow-wrap:anywhere]">{t('hello', { name })}</h2>
          <p className="text-sm text-muted-foreground">{memberSince}</p>
        </div>
        <p className="flex flex-col sm:items-end">
          <span className="text-3xl font-black tabular-nums text-trust">{trustScore}</span>
          <span className="text-xs text-muted-foreground">{t('trust')}</span>
        </p>
        <Link href="/post-listing" className={cn(buttonVariants({ size: 'sm' }), 'max-sm:ml-auto')}>
          {t('sell')}
        </Link>
      </Card>
      <ul className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <li>
          <Tile
            icon="mail"
            tint="#2563eb"
            label={t('messages')}
            value={unread === null ? '–' : String(unread)}
          >
            {(content, className) => (
              <Link href="/messages" className={className}>
                {content}
              </Link>
            )}
          </Tile>
        </li>
        <li>
          <Tile
            icon="shopping-bag"
            tint="#c2410c"
            label={t('waiting')}
            value={waiting ? String(waiting.buyer + waiting.seller) : '–'}
          >
            {(content, className) => (
              <Link
                // Satışta bekleyen varsa süresi işleyen odur: satış sekmesi açılır.
                href={{
                  pathname: '/account/orders',
                  query: waiting?.seller ? { role: 'seller' } : {},
                }}
                className={className}
                data-testid="overview-waiting"
              >
                {content}
              </Link>
            )}
          </Tile>
        </li>
        <li>
          <Tile icon="heart" tint="#db2777" label={t('favorites')} value={favorites}>
            {(content, className) => (
              <Link href="/account/favorites" className={className}>
                {content}
              </Link>
            )}
          </Tile>
        </li>
        <li>
          <Tile
            icon="coins"
            tint="#15803d"
            label={t('balance')}
            value={wallet ? formatPrice(wallet.available, locale) : '–'}
          >
            {(content, className) => (
              <Link href="/account/wallet" className={className}>
                {content}
              </Link>
            )}
          </Tile>
        </li>
      </ul>
      {recent.length > 0 ? (
        <Card className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">{t('recent')}</h2>
            <Link
              href="/account/orders"
              className="text-sm font-semibold text-primary hover:underline"
            >
              {t('allOrders')}
            </Link>
          </div>
          <ul className="grid gap-3 sm:grid-cols-3" data-testid="recent-orders">
            {recent.map((order) => (
              <li key={order.id}>
                <Link
                  href={{ pathname: '/account/orders/[id]', params: { id: order.id } }}
                  className="flex h-full items-center gap-3 rounded-xl border border-border p-2 transition hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <OrderThumb cover={order.listing.cover} className="size-14" />
                  <span className="flex min-w-0 flex-col items-start gap-1">
                    <span className="line-clamp-2 text-sm font-medium">{order.listing.title}</span>
                    <Badge tone={statusTone(order.status)}>
                      {tOrders(`status.${order.status}`)}
                    </Badge>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </section>
  );
}
