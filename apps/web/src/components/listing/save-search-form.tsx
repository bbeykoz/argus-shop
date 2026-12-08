'use client';

import { buttonVariants } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { Link } from '../../i18n/navigation';
import { IDLE } from '@argus/bff';
import type { SavedFilters } from '../../lib/search-url';
import { saveSearchAction } from '../../server/actions/engagement';
import { FormAlert, SubmitButton, TextField } from '../form-parts';

/** "Aramayı kaydet": geçerli kategori ve süzgeçler bir adla kaydedilir. */
export function SaveSearchForm({
  categoryId,
  filters,
  defaultName,
  loginHref,
}: {
  readonly categoryId: string | null;
  readonly filters: SavedFilters;
  readonly defaultName: string;
  readonly loginHref?: string | undefined;
}) {
  const t = useTranslations('web.savedSearches');
  const [state, action] = useActionState(
    saveSearchAction.bind(null, { categoryId, filters }),
    IDLE,
  );
  if (loginHref) {
    return (
      <Link
        href={loginHref as never}
        className={buttonVariants({ variant: 'outline', size: 'sm' })}
        data-testid="save-search-login"
      >
        {t('save')}
      </Link>
    );
  }
  return (
    <details className="rounded-lg border border-border p-3" data-testid="save-search">
      <summary className="cursor-pointer text-sm font-medium">{t('save')}</summary>
      <form action={action} className="mt-3 flex flex-col gap-3">
        <TextField
          name="name"
          label={t('name')}
          state={state}
          defaultValue={defaultName}
          maxLength={80}
          required
        />
        <FormAlert state={state} />
        <SubmitButton size="sm" className="self-start">
          {t('submit')}
        </SubmitButton>
      </form>
    </details>
  );
}
