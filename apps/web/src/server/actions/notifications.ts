'use server';

import type { FormState } from '@argus/bff';
import { getTranslations } from 'next-intl/server';
import type { Channel, NotificationPage } from '../../lib/notifications';
import { api } from '../api';
import { failure, success } from '../form';
import { loadNotifications } from '../notifications';

/** Bildirim merkezi işlemleri (Faz 4e). API hataları isteğin dilinde döner. */

const ID = /^[a-z]{2}_[0-9a-f-]{36}$/;

export async function markNotificationReadAction(id: string): Promise<void> {
  if (!ID.test(id)) return;
  await api(`/v1/notifications/${id}/read`, { method: 'POST' });
}

export async function markAllNotificationsReadAction(): Promise<FormState> {
  const result = await api('/v1/notifications/read-all', { method: 'POST' });
  return result.ok ? success() : failure(result.error);
}

export async function olderNotificationsAction(before: string): Promise<NotificationPage> {
  return loadNotifications(before);
}

export async function setNotificationPreferenceAction(
  category: string,
  channel: Channel,
  enabled: boolean,
): Promise<FormState> {
  const result = await api('/v1/notifications/preferences', {
    method: 'PUT',
    body: { category, channel, enabled },
  });
  if (result.ok) {
    const t = await getTranslations('notifications.settings');
    return success(t('saved'));
  }
  return failure(result.error);
}
