import { isBlocked } from '../lib/standing';
import { loadUnread } from '../server/messaging';
import { currentUser } from '../server/session';
import { BottomNavBar } from './bottom-nav-bar';

/** Telefonun alt menüsü: oturum bilgisi sunucuda okunur (başlıkla aynı, istek başına bir kez). */
export async function BottomNav() {
  const me = await currentUser();
  const unread = me ? ((await loadUnread()) ?? 0) : 0;
  return (
    <BottomNavBar
      signedIn={me !== null}
      unread={unread}
      publishClosed={isBlocked(me?.status, 'publish')}
    />
  );
}
