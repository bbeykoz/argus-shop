'use client';

import type { Currency, Locale } from '@argus/types';
import { buttonVariants } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { Link } from '../../i18n/navigation';
import { IDLE } from '../../lib/form-state';
import { saveSearchAction } from '../../server/actions/engagement';
import { FormAlert, SubmitButton, TextField } from '../form-parts';

/** "Aramayı kaydet": geçerli kategori ve filtreler bir adla kaydedilir. */
export function SaveSearchForm({
  categoryId,
  currency,
  locale,
  params,
  defaultName,
  loginHref,
}: {
  readonly categoryId: string | null;
  readonly currency: Currency;
  readonly locale: Locale;
  /** Sayfanın adres çubuğundaki filtreler (`place`, `min`, `max`, `sort`). */
  readonly params: Readonly<Record<string, string>>;
  readonly defaultName: string;
  readonly loginHref?: string;
}) {
  const t = useTranslations('web.savedSearches');
  const [state, action] = useActionState(
    saveSearchAction.bind(null, { categoryId, currency, locale }),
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
        {Object.entries(params).map(([key, value]) => (
          <input key={key} type="hidden" name={key} value={value} />
        ))}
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
