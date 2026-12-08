import { cache } from 'react';
import type { NotificationPage, PreferenceMatrix } from '../lib/notifications';
import { api } from './api';
import { currentUser } from './session';

/** Bildirim merkezi okumaları (Faz 4e, istek başına bir kez). */

const ID = /^[a-z]{2}_[0-9a-f-]{36}$/;

export async function loadNotifications(before?: string): Promise<NotificationPage> {
  const query = before && ID.test(before) ? `?before=${encodeURIComponent(before)}` : '';
  const result = await api<NotificationPage>(`/v1/notifications${query}`);
  return result.ok ? result.data : { items: [], nextBefore: null, unread: 0 };
}

export const loadNotificationUnread = cache(async (): Promise<number> => {
  if (!(await currentUser())) return 0;
  const result = await api<{ notifications: number }>('/v1/notifications/unread');
  return result.ok ? result.data.notifications : 0;
});

export async function loadPreferences(): Promise<PreferenceMatrix | null> {
  const result = await api<PreferenceMatrix>('/v1/notifications/preferences');
  return result.ok ? result.data : null;
}
