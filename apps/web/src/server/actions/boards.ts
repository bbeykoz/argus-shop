'use server';

import type { FormState } from '@argus/bff';
import type { Locale } from '@argus/types';
import { getLocale, getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { serverEnv } from '../../env';
import { getPathname } from '../../i18n/navigation';
import {
  BOARD_CHOICES,
  boardCookieName,
  boardCookieValue,
  isBoardToken,
  type BoardChoice,
  type BoardIdentity,
} from '../../lib/boards';
import { isUuid } from '../../lib/listing-api';
import { api } from '../api';
import { boardIdentity, loadBoard } from '../boards';
import { failure, success } from '../form';
import { currentUser } from '../session';

/** Birlikte seçelim işlemleri (ADR-0143). */

const COOKIE_SECONDS = 90 * 24 * 60 * 60;

async function invalid<T>(): Promise<FormState<T>> {
  const t = await getTranslations('common');
  return { status: 'error', message: t('errors.notFound') };
}

/** Liste açar ve sayfasına gider. Girişsiz ziyaretçi önce giriş yapar, `back` sayfasına döner. */
export async function createBoardAction(
  listingIds: readonly string[],
  title: string,
  back: string,
): Promise<FormState> {
  if (!Array.isArray(listingIds) || !listingIds.every(isUuid)) return invalid();
  const locale = (await getLocale()) as Locale;
  if (!(await currentUser())) {
    redirect(`${getPathname({ href: '/login', locale })}?next=${encodeURIComponent(back)}`);
  }
  const result = await api<{ token: string }>('/v1/me/boards', {
    method: 'POST',
    body: { listingIds, title },
  });
  if (!result.ok) return failure(result.error);
  redirect(
    getPathname({
      href: { pathname: '/choose-together/[token]', params: { token: result.data.token } },
      locale,
    }),
  );
}

export async function deleteBoardAction(token: string): Promise<FormState> {
  if (!isBoardToken(token)) return invalid();
  const result = await api(`/v1/me/boards/${token}`, { method: 'DELETE' });
  if (!result.ok) return failure(result.error);
  revalidatePath('/[locale]/account/favorites', 'page');
  return success();
}

/** Oy verir (`null` geri alır). Adı yalnızca ilk oyda gerekir; sonrası çerezdeki anahtarla. */
export async function voteBoardAction(
  token: string,
  listingId: string,
  choice: BoardChoice | null,
  name: string | null,
): Promise<FormState> {
  if (!isBoardToken(token) || !isUuid(listingId)) return invalid();
  if (choice !== null && !BOARD_CHOICES.includes(choice)) return invalid();
  const [voter, me, board] = await Promise.all([
    boardIdentity(token),
    currentUser(),
    loadBoard(token),
  ]);
  const result = await api<{ voter: BoardIdentity }>(`/v1/boards/${token}/votes`, {
    method: 'PUT',
    auth: false,
    body: {
      listingId,
      choice,
      ...(voter ? { voter } : {}),
      ...(name ? { name } : {}),
      own: me !== null && me.id === board?.owner.id,
    },
  });
  if (!result.ok) return failure(result.error);
  const secure = serverEnv().cookieSecure;
  (await cookies()).set(boardCookieName(token, secure), boardCookieValue(result.data.voter), {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: COOKIE_SECONDS,
  });
  revalidatePath('/[locale]/choose-together/[token]', 'page');
  return success();
}
