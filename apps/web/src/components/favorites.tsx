'use client';

import { Button, Select } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useState, useTransition } from 'react';
import { IDLE, type FormState } from '@argus/bff';
import type { FavoriteList } from '../lib/listing-api';
import {
  createFavoriteListAction,
  deleteFavoriteListAction,
  deleteSavedSearchAction,
  favoriteNotifyAllAction,
  toggleFavoriteAction,
  updateFavoriteAction,
  updateSavedSearchAction,
} from '../server/actions/engagement';
import { FormAlert, SubmitButton, TextField } from './form-parts';

/** Sunucu işlemini çalıştırır; hata mesajını gösterir. */
function useServerTask() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (task: () => Promise<FormState<unknown>>) =>
    startTransition(async () => {
      const result = await task();
      setError(result.status === 'error' ? (result.message ?? null) : null);
    });
  return { pending, error, run };
}

function TaskError({ error }: { readonly error: string | null }) {
  return error ? (
    <p role="alert" className="text-xs text-danger">
      {error}
    </p>
  ) : null;
}

/** Favori satırının denetimleri: fiyat alarmı, liste, çıkar. Telefonda tek satır. */
export function FavoriteControls({
  listingId,
  listId,
  notify,
  lists,
}: {
  readonly listingId: string;
  readonly listId: string | null;
  readonly notify: boolean;
  readonly lists: readonly FavoriteList[];
}) {
  const t = useTranslations('web.favorites');
  const { pending, error, run } = useServerTask();
  return (
    <div
      className="flex flex-wrap items-center gap-2 text-sm sm:w-44 sm:flex-col sm:items-stretch"
      data-testid="favorite-controls"
    >
      <label
        title={t('notify')}
        className="relative inline-flex h-9 items-center justify-center gap-2 rounded-full border border-border px-3 text-muted-foreground has-[:checked]:border-primary has-[:checked]:bg-primary/15 has-[:checked]:font-semibold has-[:checked]:text-foreground has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring"
      >
        <input
          type="checkbox"
          defaultChecked={notify}
          disabled={pending}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
          data-testid="favorite-notify"
          onChange={(event) =>
            run(() => updateFavoriteAction(listingId, { notify: event.target.checked }))
          }
        />
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          width={16}
          height={16}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4" />
        </svg>
        <span>{t('notifyShort')}</span>
      </label>
      {lists.length > 0 ? (
        <Select
          aria-label={t('moveTo')}
          defaultValue={listId ?? ''}
          disabled={pending}
          className="h-9 min-w-0 max-sm:w-auto max-sm:flex-1"
          onChange={(event) =>
            run(() => updateFavoriteAction(listingId, { listId: event.target.value || null }))
          }
        >
          <option value="">{t('noList')}</option>
          {lists.map((list) => (
            <option key={list.id} value={list.id}>
              {list.name}
            </option>
          ))}
        </Select>
      ) : null}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={pending}
        aria-label={t('remove')}
        className="max-sm:ml-auto"
        data-testid="favorite-remove"
        onClick={() => run(() => toggleFavoriteAction(listingId, false))}
      >
        {t('removeShort')}
      </Button>
      <TaskError error={error} />
    </div>
  );
}

export function CreateListForm() {
  const t = useTranslations('web.favorites');
  const [state, action] = useActionState(createFavoriteListAction, IDLE);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2" data-testid="create-list">
      <TextField name="name" label={t('newList')} state={state} maxLength={60} required />
      <FormAlert state={state} />
      <SubmitButton variant="outline">{t('createList')}</SubmitButton>
    </form>
  );
}

export function DeleteListButton({ id }: { readonly id: string }) {
  const t = useTranslations('web.favorites');
  const { pending, error, run } = useServerTask();
  return (
    <div className="flex flex-col gap-1">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={pending}
        data-testid="delete-list"
        onClick={() => {
          if (window.confirm(t('confirmDeleteList'))) run(() => deleteFavoriteListAction(id));
        }}
      >
        {t('deleteList')}
      </Button>
      <TaskError error={error} />
    </div>
  );
}

/** Bütün favorilerde fiyat düşüşü e-postasını açar veya kapatır. */
export function NotifyAllButtons() {
  const t = useTranslations('web.favorites');
  const { pending, error, run } = useServerTask();
  const [message, setMessage] = useState<string | null>(null);
  const set = (notify: boolean) =>
    run(async () => {
      const result = await favoriteNotifyAllAction(notify);
      setMessage(result.status === 'success' ? (result.message ?? null) : null);
      return result;
    });
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span>{t('notifyAll')}</span>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() => set(true)}
      >
        {t('notifyOn')}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending}
        data-testid="notify-all-off"
        onClick={() => set(false)}
      >
        {t('notifyOff')}
      </Button>
      <span aria-live="polite" className="text-xs text-muted-foreground">
        {message}
      </span>
      <TaskError error={error} />
    </div>
  );
}

/** Kayıtlı arama satırının denetimleri. */
export function SavedSearchControls({
  id,
  notify,
}: {
  readonly id: string;
  readonly notify: boolean;
}) {
  const t = useTranslations('web.savedSearches');
  const { pending, error, run } = useServerTask();
  return (
    <div className="flex flex-col items-start gap-2 text-sm">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          defaultChecked={notify}
          disabled={pending}
          onChange={(event) =>
            run(() => updateSavedSearchAction(id, { notify: event.target.checked }))
          }
        />
        {t('notify')}
      </label>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending}
        data-testid="saved-search-delete"
        onClick={() => run(() => deleteSavedSearchAction(id))}
      >
        {t('delete')}
      </Button>
      <TaskError error={error} />
    </div>
  );
}
