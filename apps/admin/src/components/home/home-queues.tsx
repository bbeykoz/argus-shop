import type { Market } from '@argus/types';
import { Alert, cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../i18n/navigation';
import { marketSegment } from '../../lib/staff';
import { sortQueues } from '../../lib/work-queues';
import { formatters } from '../../server/format';
import { loadWorkQueues } from '../../server/work-queues';
import { NavIcon } from '../nav-icon';

/** Bekleyen işler: işi olan kuyruk turuncu ve önde, boş kuyruk soluk. */
export async function HomeQueues({ market }: { readonly market: Market }) {
  const [t, format, result] = await Promise.all([
    getTranslations('admin.home.queues'),
    formatters(market),
    loadWorkQueues(market),
  ]);
  if (!result.ok) return <Alert tone="danger">{result.error.message}</Alert>;
  const queues = sortQueues(result.data.items);
  if (queues.length === 0) return null;
  const total = queues.reduce((sum, queue) => sum + queue.count, 0);
  return (
    <section className="flex flex-col gap-3" aria-labelledby="home-queues">
      <h2 id="home-queues" className="text-lg font-semibold">
        {t('title', { count: total })}
      </h2>
      <ul
        className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-3"
        data-testid="home-queues"
      >
        {queues.map(({ key, count, path }) => (
          <li key={key}>
            <Link
              href={`/${marketSegment(market)}${path}`}
              className={cn(
                'flex h-full items-center gap-3 rounded-xl border bg-card p-4 transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-black/30 focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transform-none',
                count > 0 ? 'border-primary/60' : 'border-border text-muted-foreground',
              )}
              data-testid={`queue-${key}`}
            >
              <span
                className={cn(
                  'grid size-11 shrink-0 place-items-center rounded-xl',
                  count > 0 ? 'bg-primary text-primary-foreground' : 'bg-muted',
                )}
              >
                <NavIcon name={key} />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-2xl font-extrabold leading-tight tabular-nums">
                  {format.number(count)}
                </span>
                <span className="text-sm leading-tight">{t(`labels.${key}`)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
