import type { Locale } from '@argus/types';
import { buttonVariants, cn } from '@argus/ui';
import { localParts } from '@argus/config';
import { getTranslations } from 'next-intl/server';
import { calendarFile, calendarHref, dayLabel, type ViewingView } from '../../lib/viewings';
import { Link } from '../../i18n/navigation';
import { CancelViewing } from './cancel-viewing';

/**
 * Alınmış randevu: koparılmış takvim yaprağı, saat, karşı taraf ve buluşma notu. İlan sayfasında
 * ilan adı yazılmaz (`compact`).
 */
export async function ViewingTicket({
  viewing,
  slotMinutes,
  locale,
  timeZone,
  compact = false,
}: {
  readonly viewing: ViewingView;
  readonly slotMinutes: number;
  readonly locale: Locale;
  readonly timeZone: string;
  readonly compact?: boolean;
}) {
  const t = await getTranslations('web.viewings');
  const { day, hour } = localParts(new Date(viewing.startsAt), timeZone);
  const label = dayLabel(day, locale);
  const title = t('calendarTitle', { title: viewing.listing.title });
  const href = calendarHref(calendarFile(viewing, title, slotMinutes, new Date()));
  return (
    <article
      className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card-solid sm:flex-row"
      data-testid="viewing-ticket"
      data-role={viewing.role}
    >
      <div className="flex shrink-0 items-center gap-4 border-b-2 border-dashed border-border bg-muted/40 p-4 sm:flex-col sm:justify-center sm:border-r-2 sm:border-b-0">
        <p className="flex w-16 flex-col overflow-hidden rounded-xl border border-border bg-card-solid text-center shadow-sm">
          <span className="bg-danger py-0.5 text-xs font-bold text-danger-foreground">
            {label.month}
          </span>
          <span className="text-3xl leading-tight font-black tabular-nums">{label.number}</span>
          <span className="pb-1 text-xs text-muted-foreground">{label.weekday}</span>
        </p>
        <p className="text-2xl font-black tabular-nums" data-testid="viewing-time">
          {hour}
        </p>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-4">
        <p className="text-xs font-semibold text-trust">{t(`role.${viewing.role}`)}</p>
        {compact ? (
          <p className="font-bold">{t('booked')}</p>
        ) : (
          <Link
            href={{ pathname: '/listing/[slug]', params: { slug: viewing.listing.id } }}
            className="line-clamp-2 font-bold hover:underline"
          >
            {viewing.listing.title}
          </Link>
        )}
        {viewing.person ? (
          <p className="text-sm text-muted-foreground">
            {t(`with.${viewing.role}`, { name: viewing.person })}
          </p>
        ) : null}
        {viewing.note ? (
          <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm whitespace-pre-line">
            <span className="block text-xs font-semibold text-muted-foreground">{t('note')}</span>
            {viewing.note}
          </p>
        ) : null}
        <div className="mt-auto flex flex-wrap items-start gap-2 pt-1">
          <a
            href={href}
            download="argus-randevu.ics"
            className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
            data-testid="viewing-calendar"
          >
            {t('calendar')}
          </a>
          <CancelViewing id={viewing.id} />
        </div>
      </div>
    </article>
  );
}
