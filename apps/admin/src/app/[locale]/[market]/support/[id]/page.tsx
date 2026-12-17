import { Alert, Badge, Card, cn } from '@argus/ui';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ActionButton } from '../../../../../components/action-button';
import { NoAccess } from '../../../../../components/shell';
import {
  DeskCloseForm,
  DeskReplyForm,
  DeskUpdateForm,
} from '../../../../../components/support/desk-forms';
import { Link } from '../../../../../i18n/navigation';
import { marketSegment } from '../../../../../lib/staff';
import {
  isTicketOf,
  priorityTone,
  systemMessage,
  type DeskMessage,
} from '../../../../../lib/support';
import { claimTicketAction, releaseTicketAction } from '../../../../../server/actions/support';
import { formatters } from '../../../../../server/format';
import { staffAccess } from '../../../../../server/guard';
import { loadSupportTicket } from '../../../../../server/support';

/**
 * Destek talebi (SUPPORT, ADR-0062): yazışma (iç notlar dahil), kullanıcı ve bağlı sipariş/ilan,
 * üstlen/bırak, yanıt ve iç not, öncelik/konu, kapatma.
 */
export default async function SupportTicketPage({
  params,
}: PageProps<'/[locale]/[market]/support/[id]'>) {
  const { market: segment, id } = await params;
  const access = await staffAccess(segment, 'SUPPORT');
  if (!access.ok) return <NoAccess />;
  if (!isTicketOf(id, access.market)) notFound();
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadSupportTicket(access.market, id);
  if (!result.ok) {
    if (result.error.status === 404) notFound();
    return <Alert tone="danger">{result.error.message}</Alert>;
  }
  const ticket = result.data;
  const has = (action: (typeof ticket.actions)[number]) => ticket.actions.includes(action);
  const can = {
    claim: has('claim'),
    release: has('release'),
    reply: has('reply'),
    close: has('close'),
    note: has('note'),
    update: has('update'),
  };
  const base = `/${marketSegment(access.market)}/support`;

  const author = (message: DeskMessage) => {
    if (message.author === 'USER') return ticket.user.name ?? t('admin.support.chat.user');
    const name = message.staff?.mine ? t('admin.support.ownerMe') : (message.staff?.name ?? '');
    return message.internal
      ? t('admin.support.chat.note', { name })
      : t('admin.support.chat.staff', { name });
  };

  return (
    <div className="flex flex-col gap-6" data-testid="desk-ticket">
      <div className="flex flex-col gap-1">
        <Link href={base} className="text-sm text-primary hover:underline">
          {t('admin.support.back')}
        </Link>
        <h1 className="text-2xl font-bold">{ticket.subject}</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>{ticket.reference}</span>
          <Badge tone={ticket.status === 'OPEN' ? 'accent' : 'neutral'} data-testid="desk-status">
            {t(`support.statuses.${ticket.status}`)}
          </Badge>
          <Badge tone={priorityTone(ticket.priority)}>
            {t(`support.priorities.${ticket.priority}`)}
          </Badge>
          {ticket.overdue ? <Badge tone="accent">{t('admin.support.overdue')}</Badge> : null}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t('admin.support.chat.title')}</h2>
          <ol className="flex flex-col gap-2" data-testid="desk-messages">
            {ticket.messages.map((message) => {
              if (message.author === 'SYSTEM') {
                const key = systemMessage(message.body);
                return key ? (
                  <li key={message.id} className="text-center text-xs text-muted-foreground">
                    {t(`support.system.${key}`)} · {format.dateTime(message.createdAt)}
                  </li>
                ) : null;
              }
              return (
                <li
                  key={message.id}
                  className={cn(
                    'flex flex-col gap-1 rounded-md border p-2 text-sm',
                    message.internal
                      ? 'border-warning/50 bg-warning/10'
                      : message.author === 'STAFF'
                        ? 'border-primary/40 bg-primary/5'
                        : 'border-border',
                  )}
                  data-testid="desk-message"
                  data-internal={message.internal ? 'true' : 'false'}
                >
                  <span className="text-xs text-muted-foreground">
                    {author(message)} · {format.dateTime(message.createdAt)}
                  </span>
                  <span className="whitespace-pre-wrap break-words" lang={ticket.locale}>
                    {message.body}
                  </span>
                  {message.attachments.length > 0 ? (
                    <ul className="flex flex-wrap gap-2">
                      {message.attachments.map((file, index) => (
                        <li key={file.url}>
                          <a
                            href={file.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-primary hover:underline"
                          >
                            {file.contentType === 'application/pdf'
                              ? t('admin.support.chat.pdf', { index: index + 1 })
                              : t('admin.support.chat.image', { index: index + 1 })}
                          </a>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ol>
          {can.note ? (
            <DeskReplyForm market={segment} ticketId={ticket.id} canReply={can.reply} />
          ) : (
            <p className="text-sm text-muted-foreground">{t('admin.support.chat.closed')}</p>
          )}
        </Card>

        <div className="flex flex-col gap-6">
          <Card className="flex flex-col gap-2 text-sm">
            <dl className="grid gap-2">
              <dt className="text-muted-foreground">{t('admin.support.user')}</dt>
              <dd data-testid="desk-user">
                <Link
                  href={`/${marketSegment(access.market)}/users/${ticket.user.id}`}
                  className="text-primary hover:underline"
                >
                  {ticket.user.name ?? ticket.user.id}
                </Link>
                {ticket.user.locale ? ` · ${ticket.user.locale}` : ''}
              </dd>
              <dt className="text-muted-foreground">{t('admin.support.category')}</dt>
              <dd>{t(`support.categories.${ticket.category}`)}</dd>
              <dt className="text-muted-foreground">{t('admin.support.opened')}</dt>
              <dd>{format.dateTime(ticket.createdAt)}</dd>
              {ticket.respondBy ? (
                <>
                  <dt className="text-muted-foreground">{t('admin.support.respondByLabel')}</dt>
                  <dd>{format.dateTime(ticket.respondBy)}</dd>
                </>
              ) : null}
              {ticket.autoCloseAt ? (
                <>
                  <dt className="text-muted-foreground">{t('admin.support.autoClose')}</dt>
                  <dd>{format.dateTime(ticket.autoCloseAt)}</dd>
                </>
              ) : null}
              {ticket.order ? (
                <>
                  <dt className="text-muted-foreground">{t('admin.support.order')}</dt>
                  <dd>
                    {ticket.order.title} ·{' '}
                    {t(`web.orders.status.${ticket.order.status}` as 'web.orders.status.PAID')}
                  </dd>
                </>
              ) : null}
              {ticket.listing ? (
                <>
                  <dt className="text-muted-foreground">{t('admin.support.listing')}</dt>
                  <dd>{ticket.listing.title}</dd>
                </>
              ) : null}
              <dt className="text-muted-foreground">{t('admin.support.owner')}</dt>
              <dd data-testid="desk-owner">
                {ticket.assignee
                  ? ticket.assignee.mine
                    ? t('admin.support.ownerMe')
                    : (ticket.assignee.name ?? '')
                  : t('admin.support.ownerNone')}
              </dd>
              {ticket.rating ? (
                <>
                  <dt className="text-muted-foreground">{t('admin.support.rating')}</dt>
                  <dd data-testid="desk-rating">
                    {t('admin.support.rated', { rating: ticket.rating })}
                    {ticket.ratingComment ? ` · ${ticket.ratingComment}` : ''}
                  </dd>
                </>
              ) : null}
            </dl>
            {can.claim ? (
              <ActionButton
                action={claimTicketAction.bind(null, segment, ticket.id)}
                label={t('admin.support.claim')}
                testId="desk-claim"
              />
            ) : null}
            {can.release ? (
              <ActionButton
                action={releaseTicketAction.bind(null, segment, ticket.id)}
                label={t('admin.support.release')}
                variant="outline"
                size="sm"
                testId="desk-release"
              />
            ) : null}
          </Card>
          {can.update ? (
            <Card>
              <DeskUpdateForm
                market={segment}
                ticketId={ticket.id}
                priority={ticket.priority}
                category={ticket.category}
              />
            </Card>
          ) : null}
          {can.close ? (
            <Card>
              <DeskCloseForm market={segment} ticketId={ticket.id} />
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
