'use client';

import { useTranslations } from 'next-intl';
import { useTransition } from 'react';
import { deleteBoardAction } from '../../server/actions/boards';

export function DeleteBoardButton({ token }: { readonly token: string }) {
  const t = useTranslations('web.boards');
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (!window.confirm(t('confirmDelete'))) return;
        start(async () => void (await deleteBoardAction(token)));
      }}
      className="rounded-md px-2 py-1 text-xs font-medium text-white/80 underline-offset-4 hover:text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50"
      data-testid="board-delete"
    >
      {t('delete')}
    </button>
  );
}
