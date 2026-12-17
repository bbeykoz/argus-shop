import { Alert, Badge, cn } from '@argus/ui';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Section } from '../../../../../components/page-shell';
import { Stars } from '../../../../../components/reviews/stars';
import { CloseTicketButton } from '../../../../../components/support/close-button';
import { TicketRatingForm } from '../../../../../components/support/rating-form';
import { TicketReplyForm } from '../../../../../components/support/reply-form';
import { Link } from '../../../../../i18n/navigation';
import { statusTone, systemMessage } from '../../../../../lib/support';
import { pageContext } from '../../../../../server/context';
import { requireUser } from '../../../../../server/require-user';
import { loadTicket } from '../../../../../server/support';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.support');
  return { title: t('title'), robots: { index: false } };
}

/**
 * Destek talebi (Faz 8j, ADR-0062): yazışma, ekler, yanıt, kapatma ve puan. Görevlinin adı
 * gösterilmez; yanıtlar "Argus Destek" olarak görünür.
 */
export default async function TicketPage({ params }: PageProps<'/[locale]/account/support/[id]'>) {
  const { id } = await params;
  await requireUser({ pathname: '/account/support/[id]', params: { id } });
  const ticket = await loadTicket(id);
  if (!ticket) notFound();
  const t = await getTranslations('web.support');
  const ts = await getTranslations('support');
  const { dateTime, config } = await pageContext();
  const support = config.support;

  return (
    <Section
      title={ticket.subject}
      description={`${ticket.reference} · ${ts(`categories.${ticket.category}`)}`}
    >
      <div className="flex flex-wrap items-center gap-2" data-testid="support-ticket-status">
        <Badge tone={statusTone(ticket.status)}>{ts(`statuses.${ticket.status}`)}</Badge>
        <span className="text-xs text-muted-foreground">
          {t('opened', { date: dateTime(ticket.createdAt) })}
        </span>
      </div>
      {ticket.order ? (
        <p className="text-sm">
          {t('ticket.order')}{' '}
          <Link
            href={{ pathname: '/account/orders/[id]', params: { id: ticket.order.id } }}
            className="text-primary hover:underline"
          >
            {ticket.order.title}
          </Link>
        </p>
      ) : null}
      {ticket.listing ? (
        <p className="text-sm">
          {t('ticket.listing')} <span className="font-medium">{ticket.listing.title}</span>
        </p>
      ) : null}
      {ticket.autoCloseAt ? (
        <Alert tone="info" data-testid="support-auto-close">
          {t('ticket.autoClose', { date: dateTime(ticket.autoCloseAt) })}
        </Alert>
      ) : null}

      <ol className="flex flex-col gap-3" data-testid="support-messages">
        {ticket.messages.map((message) => {
          const system = message.author === 'SYSTEM' ? systemMessage(message.body) : null;
          if (message.author === 'SYSTEM') {
            return system ? (
              <li
                key={message.id}
                className="text-center text-xs text-muted-foreground"
                data-testid="support-system"
              >
                {ts(`system.${system}`)} · {dateTime(message.createdAt)}
              </li>
            ) : null;
          }
          const staff = message.author === 'STAFF';
          return (
            <li
              key={message.id}
              className={cn(
                'flex flex-col gap-1 rounded-md border p-3 text-sm',
                staff ? 'border-primary/40 bg-primary/5' : 'border-border',
              )}
              data-testid="support-message"
              data-author={message.author}
            >
              <span className="text-xs text-muted-foreground">
                {staff ? t('ticket.staff') : t('ticket.you')} · {dateTime(message.createdAt)}
              </span>
              <p className="whitespace-pre-wrap break-words" lang={ticket.locale}>
                {message.body}
              </p>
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
                          ? t('ticket.pdf', { index: index + 1 })
                          : t('ticket.image', { index: index + 1 })}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ol>

      {ticket.canReply ? (
        <TicketReplyForm
          ticketId={ticket.id}
          limits={support.attachments}
          messageMax={support.messageMax}
        />
      ) : ticket.status === 'CLOSED' ? (
        <p className="text-sm text-muted-foreground" data-testid="support-closed">
          {t('ticket.closedNote')}{' '}
          <Link href="/account/support/new" className="text-primary hover:underline">
            {t('new')}
          </Link>
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">{t('ticket.limit')}</p>
      )}
      {ticket.canClose ? <CloseTicketButton ticketId={ticket.id} /> : null}
      {ticket.canRate ? <TicketRatingForm ticketId={ticket.id} /> : null}
      {ticket.rating ? (
        <div className="flex flex-col gap-1 text-sm" data-testid="support-rated">
          <span className="font-medium">{t('rating.yours')}</span>
          <Stars rating={ticket.rating} label={t('rating.stars', { count: ticket.rating })} />
          {ticket.ratingComment ? <p>{ticket.ratingComment}</p> : null}
        </div>
      ) : null}
      <Link href="/account/support" className="text-sm text-primary hover:underline">
        {t('back')}
      </Link>
    </Section>
  );
}
