'use client';

import type { FormState } from '@argus/bff';
import { IDLE } from '@argus/bff';
import { Button, Input, type ButtonProps } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useRef, useState, useTransition } from 'react';
import { createBoardAction } from '../../server/actions/boards';
import { FormAlert, useHydrated } from '../form-parts';

const here = () => window.location.pathname + window.location.search;

/** Seçili ilanlarla liste açan düğme (karşılaştırma tepsisi). */
export function AskFriendsButton({
  listingIds,
  ...props
}: { readonly listingIds: readonly string[] } & Omit<ButtonProps, 'onClick' | 'children'>) {
  const t = useTranslations('web.boards');
  const [state, setState] = useState<FormState>(IDLE);
  const [pending, start] = useTransition();
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        disabled={pending || listingIds.length < 2}
        aria-busy={pending}
        onClick={() => start(async () => setState(await createBoardAction(listingIds, '', here())))}
        data-testid="board-ask"
        {...props}
      >
        {t('ask')}
      </Button>
      <FormAlert state={state} />
    </>
  );
}

export interface BoardOption {
  readonly id: string;
  readonly title: string;
  readonly cover: string | null;
  readonly price: string | null;
}

/** Favorilerden seçerek liste açma. */
export function BoardPicker({
  options,
  max,
}: {
  readonly options: readonly BoardOption[];
  readonly max: number;
}) {
  const t = useTranslations('web.boards');
  const dialog = useRef<HTMLDialogElement>(null);
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const [title, setTitle] = useState('');
  const [state, setState] = useState<FormState>(IDLE);
  const [pending, start] = useTransition();
  const hydrated = useHydrated();
  const toggle = (id: string) =>
    setChosen((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  return (
    <>
      <Button
        disabled={!hydrated}
        onClick={() => dialog.current?.showModal()}
        data-testid="board-open"
      >
        {t('start')}
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby="board-picker-title"
        className="m-auto w-[min(34rem,calc(100vw-1.5rem))] rounded-2xl border border-border bg-card-solid p-0 text-foreground backdrop:bg-black/60"
        data-testid="board-picker"
      >
        <form
          className="flex max-h-[85dvh] flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            start(async () => setState(await createBoardAction(chosen, title, here())));
          }}
        >
          <div className="flex flex-col gap-1 border-b border-border p-4">
            <h2 id="board-picker-title" className="text-lg font-semibold">
              {t('pickTitle')}
            </h2>
            <p className="text-sm text-muted-foreground">{t('pickHint', { max })}</p>
          </div>
          <ul className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-2">
            {options.map((option) => (
              <li key={option.id}>
                <label className="flex cursor-pointer items-center gap-3 rounded-xl p-2 hover:bg-muted has-[:checked]:bg-muted has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50">
                  <input
                    type="checkbox"
                    checked={chosen.includes(option.id)}
                    disabled={!chosen.includes(option.id) && chosen.length >= max}
                    onChange={() => toggle(option.id)}
                  />
                  {option.cover ? (
                    // eslint-disable-next-line @next/next/no-img-element -- depodaki küçük görsel
                    <img
                      src={option.cover}
                      alt=""
                      width={64}
                      height={48}
                      loading="lazy"
                      className="aspect-[4/3] w-16 rounded-md bg-muted object-cover"
                    />
                  ) : (
                    <span aria-hidden className="aspect-[4/3] w-16 rounded-md bg-muted" />
                  )}
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="line-clamp-1 font-medium">{option.title}</span>
                    {option.price ? (
                      <span className="font-bold tabular-nums">{option.price}</span>
                    ) : null}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-3 border-t border-border p-4">
            <label className="flex flex-col gap-1 text-sm font-medium">
              {t('name')}
              <Input
                value={title}
                maxLength={60}
                placeholder={t('namePlaceholder')}
                onChange={(event) => setTitle(event.target.value)}
                data-testid="board-title-input"
              />
            </label>
            <FormAlert state={state} />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => dialog.current?.close()}>
                {t('cancel')}
              </Button>
              <Button
                type="submit"
                disabled={pending || chosen.length < 2}
                aria-busy={pending}
                data-testid="board-create"
              >
                {t('create', { count: chosen.length })}
              </Button>
            </div>
          </div>
        </form>
      </dialog>
    </>
  );
}
