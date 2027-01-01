'use client';

import { Alert, buttonVariants, cn } from '@argus/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { Link } from '../../i18n/navigation';
import { dayRange, type LiveChatStatus } from '../../lib/support';
import { liveChatAction } from '../../server/actions/support';

/** Dış aracın betiği bir kez yüklenir; ayar betikten önce pencereye konur. */
function loadWidget(widget: NonNullable<LiveChatStatus['widget']>): void {
  if (!widget.scriptUrl || document.querySelector('script[data-live-chat]')) return;
  (window as unknown as { argusLiveChat?: unknown }).argusLiveChat = {
    provider: widget.provider,
    siteId: widget.siteId,
    user: widget.user,
  };
  const script = document.createElement('script');
  script.src = widget.scriptUrl;
  script.async = true;
  script.dataset.liveChat = widget.provider;
  document.body.appendChild(script);
}

/** ISO hafta günü (1 = Pazartesi) dilde adıyla. */
function weekday(day: number, locale: string): string {
  // 1 Ocak 2024 Pazartesi.
  return new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2024, 0, day)),
  );
}

/**
 * Yüzen canlı destek düğmesi (Faz 8j, ADR-0062): yalnızca giriş yapmış kullanıcıya gösterilir.
 * Sayfa yükünde istek ve dış betik yoktur; durum düğmeye basılınca sorulur. Çalışma saati
 * dışında kullanıcı destek talebine yönlendirilir.
 */
export function LiveChatButton() {
  const t = useTranslations('web.support.liveChat');
  const locale = useLocale();
  const panelId = useId();
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<LiveChatStatus | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [pending, start] = useTransition();
  const button = useRef<HTMLButtonElement>(null);

  // Telefonda aşağı kaydırırken kenara çekilir: altındaki bağlantıların üstünü örtmez.
  const [tucked, setTucked] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const moved = window.scrollY - last;
      if (Math.abs(moved) < 12) return;
      last = window.scrollY;
      setTucked(moved > 0);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    start(async () => {
      const result = await liveChatAction();
      if (result.status !== 'success' || !result.data) {
        setError(result.message);
        setStatus(null);
        return;
      }
      setError(undefined);
      setStatus(result.data);
      if (result.data.available && result.data.widget) loadWidget(result.data.widget);
    });
  };

  const hours = status?.hours;
  const range = hours ? dayRange(hours.days) : null;
  const days = hours
    ? range
      ? t('days', { from: weekday(range.from, locale), to: weekday(range.to, locale) })
      : hours.days.map((d) => weekday(d, locale)).join(', ')
    : '';

  return (
    <div
      className="live-chat fixed bottom-4 right-4 z-30 flex flex-col items-end gap-2 print:hidden"
      {...(tucked && !open ? { 'data-tucked': '' } : {})}
    >
      {open ? (
        <div
          id={panelId}
          role="dialog"
          aria-labelledby={titleId}
          className="w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-card p-4 shadow-lg"
          data-testid="live-chat-panel"
        >
          <h2 id={titleId} className="mb-2 font-semibold">
            {t('title')}
          </h2>
          {pending ? (
            <p className="text-sm text-muted-foreground">{t('loading')}</p>
          ) : error ? (
            <Alert tone="danger">{error}</Alert>
          ) : status?.available && status.widget ? (
            status.widget.scriptUrl ? (
              <p className="text-sm" data-testid="live-chat-loading-widget">
                {t('opening')}
              </p>
            ) : (
              <div className="flex flex-col gap-2 text-sm" data-testid="live-chat-dev">
                <p>{t('devGreeting', { name: status.widget.user.name ?? '' })}</p>
                <p className="text-xs text-muted-foreground">{t('devNote')}</p>
              </div>
            )
          ) : status ? (
            <p className="text-sm" data-testid="live-chat-unavailable">
              {status.reason === 'outsideHours'
                ? t('outsideHours', { days, from: status.hours.from, to: status.hours.to })
                : t('disabled')}
            </p>
          ) : null}
          <Link
            href="/account/support/new"
            className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'mt-3 w-full')}
            onClick={() => setOpen(false)}
            data-testid="live-chat-ticket"
          >
            {t('openTicket')}
          </Link>
        </div>
      ) : null}
      <button
        ref={button}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className="float-button bg-primary text-primary-foreground"
        data-testid="live-chat-button"
      >
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          width={22}
          height={22}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path
            d={
              open
                ? 'M6 6l12 12M18 6L6 18'
                : 'M4 5h16v11H9l-5 4zM8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01'
            }
          />
        </svg>
        <span className="float-button-text">{open ? t('hide') : t('button')}</span>
      </button>
    </div>
  );
}
