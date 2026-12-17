import { pageContext } from '../../server/context';
import { currentUser } from '../../server/session';
import { LiveChatButton } from './live-chat-button';

/** Yüzen canlı destek düğmesi yalnızca giriş yapmış kullanıcıya ve market açtıysa. */
export async function LiveChatEntry() {
  const { config } = await pageContext();
  if (!config.support.enabled || !config.support.liveChat.enabled) return null;
  const me = await currentUser();
  return me ? <LiveChatButton /> : null;
}
