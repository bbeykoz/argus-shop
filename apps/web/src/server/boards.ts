import 'server-only';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { serverEnv } from '../env';
import {
  boardCookieName,
  isBoardToken,
  parseBoardCookie,
  type BoardIdentity,
  type BoardView,
  type MyBoard,
} from '../lib/boards';
import { api } from './api';

/** Bağlantıyla açılan liste; bozuk ya da süresi dolmuş bağlantıda null. */
export const loadBoard = cache(async (token: string): Promise<BoardView | null> => {
  if (!isBoardToken(token)) return null;
  const result = await api<BoardView>(`/v1/boards/${token}`, { auth: false });
  return result.ok ? result.data : null;
});

/** Kullanıcının süren listeleri; okunamazsa boş. */
export async function loadMyBoards(): Promise<readonly MyBoard[]> {
  const result = await api<{ items: MyBoard[] }>('/v1/me/boards');
  return result.ok ? result.data.items : [];
}

/** Bu tarayıcıdan daha önce oy verildiyse oy verenin kimliği. */
export async function boardIdentity(token: string): Promise<BoardIdentity | null> {
  const name = boardCookieName(token, serverEnv().cookieSecure);
  return parseBoardCookie((await cookies()).get(name)?.value);
}
