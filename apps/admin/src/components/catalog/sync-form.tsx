'use client';

import { IDLE, type FormState } from '@argus/bff';
import type { Market } from '@argus/types';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { marketSegment } from '../../lib/staff';
import { syncCategoryAction } from '../../server/actions/catalog';
import { FormAlert, SelectField, SubmitButton } from '../form-parts';

/** Alt ağacı yönetilen diğer markete kopyalar (hedef marketi de yönetme yetkisi gerekir). */
export function SyncForm({
  market,
  categoryId,
  targets,
}: {
  readonly market: string;
  readonly categoryId: string;
  readonly targets: readonly Market[];
}) {
  const t = useTranslations('admin.catalog.sync');
  const tm = useTranslations('common.market');
  const [state, action] = useActionState<FormState, FormData>(
    syncCategoryAction.bind(null, market, categoryId),
    IDLE,
  );
  return (
    <form action={action} className="flex flex-col gap-3" data-testid="sync-form">
      <FormAlert state={state} />
      <p className="text-sm text-muted-foreground">{t('body')}</p>
      <div className="flex flex-wrap items-end gap-3">
        <SelectField name="targetMarket" label={t('target')} state={state} className="min-w-48">
          {targets.map((target) => (
            <option key={target} value={marketSegment(target)}>
              {tm(target)}
            </option>
          ))}
        </SelectField>
        <SubmitButton variant="outline">{t('submit')}</SubmitButton>
      </div>
    </form>
  );
}
