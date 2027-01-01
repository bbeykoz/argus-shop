'use client';

import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import {
  NOTIFICATION_CHANNELS,
  type Channel,
  type PreferenceMatrix,
} from '../../lib/notifications';
import { setNotificationPreferenceAction } from '../../server/actions/notifications';

/** Kategori × kanal tercih tablosu. Seçilemeyen kanal boş, kilitli kanal işaretli ve kapalı. */
export function PreferenceMatrixForm({ matrix }: { readonly matrix: PreferenceMatrix }) {
  const t = useTranslations('notifications');
  const [state, setState] = useState(matrix.categories);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const unavailable = (channel: Channel) =>
    (channel === 'email' && !matrix.emailVerified) || (channel === 'sms' && !matrix.phoneVerified);

  const apply = (category: string, channel: Channel, enabled: boolean) =>
    setState((current) =>
      current.map((c) =>
        c.category === category
          ? {
              ...c,
              channels: c.channels.map((ch) => (ch.channel === channel ? { ...ch, enabled } : ch)),
            }
          : c,
      ),
    );

  const toggle = (category: string, channel: Channel, enabled: boolean) => {
    apply(category, channel, enabled);
    startTransition(async () => {
      const result = await setNotificationPreferenceAction(category, channel, enabled);
      const ok = result.status === 'success';
      // Kaydedilemediyse kutu eski haline döner.
      if (!ok) apply(category, channel, !enabled);
      setMessage({ ok, text: result.message ?? '' });
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-x-auto">
        <table
          className="w-full text-sm max-sm:block sm:min-w-[520px]"
          data-testid="notification-preferences"
        >
          {/* Telefonda başlık satırı yok: kanal adı her kutunun yanında yazar. */}
          <thead className="max-sm:hidden">
            <tr className="border-b border-border text-left">
              <th scope="col" className="py-2 pr-4 font-semibold">
                {t('settings.category')}
              </th>
              {NOTIFICATION_CHANNELS.map((channel) => (
                <th key={channel} scope="col" className="px-2 py-2 text-center font-semibold">
                  {t(`channels.${channel}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="max-sm:block">
            {state.map((row) => (
              <tr
                key={row.category}
                className="border-b border-border align-top max-sm:flex max-sm:flex-wrap max-sm:gap-x-5 max-sm:gap-y-2 max-sm:py-3"
              >
                <th
                  scope="row"
                  className="py-3 pr-4 text-left font-normal max-sm:w-full max-sm:p-0"
                >
                  <span className="block font-semibold">
                    {t(`categories.${row.category}.label` as 'categories.offers.label')}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {t(`categories.${row.category}.hint` as 'categories.offers.hint')}
                  </span>
                </th>
                {NOTIFICATION_CHANNELS.map((channel) => {
                  const cell = row.channels.find((c) => c.channel === channel);
                  if (!cell) {
                    return (
                      <td
                        key={channel}
                        className="px-2 py-3 text-center text-muted-foreground max-sm:hidden"
                      >
                        <span aria-hidden>—</span>
                      </td>
                    );
                  }
                  const label = `${t(`categories.${row.category}.label` as 'categories.offers.label')}: ${t(`channels.${channel}`)}`;
                  return (
                    <td key={channel} className="px-2 py-3 text-center max-sm:p-0">
                      <label className="inline-flex items-center gap-2 max-sm:py-1.5">
                        <input
                          type="checkbox"
                          aria-label={label}
                          checked={cell.enabled}
                          disabled={pending || cell.locked || unavailable(channel)}
                          onChange={(event) => toggle(row.category, channel, event.target.checked)}
                          data-testid={`pref-${row.category}-${channel}`}
                          className="size-4 accent-primary"
                        />
                        <span className="sm:hidden">{t(`channels.${channel}`)}</span>
                      </label>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-xs text-muted-foreground">
        <li>{t('settings.quietHours', matrix.quietHours)}</li>
        <li>{t('settings.smsLimit', { count: matrix.smsDailyLimit })}</li>
        {!matrix.emailVerified ? <li>{t('settings.needsEmail')}</li> : null}
        {!matrix.phoneVerified ? <li>{t('settings.needsPhone')}</li> : null}
        {matrix.pushDevices === 0 ? <li>{t('settings.pushLater')}</li> : null}
      </ul>
      <p
        role="status"
        className={message?.ok === false ? 'text-sm text-danger' : 'text-sm text-trust'}
      >
        {message?.text ?? ''}
      </p>
    </div>
  );
}
