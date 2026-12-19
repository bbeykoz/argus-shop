import * as Notifications from 'expo-notifications';
import { useEffect, useRef } from 'react';
import { pushTargetOf } from '../lib/notification-target';
import { useOpenTarget } from '../lib/use-open-target';

/**
 * Push bildirimine dokununca hedef ekran açılır (ADR-0074). Uygulama kapalıyken gelen dokunma da
 * son yanıt olarak okunur; gezinme hazır olduktan sonra (kök yığının içinde) çizilir.
 */
export function NotificationTaps() {
  const response = Notifications.useLastNotificationResponse();
  const open = useOpenTarget();
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const id = response.notification.request.identifier;
    if (handled.current === id) return;
    handled.current = id;
    const target = pushTargetOf(response.notification.request.content.data);
    if (target) open(target);
    Notifications.clearLastNotificationResponse();
  }, [response, open]);

  return null;
}
