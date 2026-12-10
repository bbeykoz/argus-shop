'use client';

import { Card, Field, fieldAria, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { IDLE, type FormState } from '@argus/bff';
import type { CodeUploadResult } from '../../lib/digital';
import { uploadCodesAction } from '../../server/actions/digital';
import { FormAlert, SubmitButton } from '../form-parts';

/**
 * Kod yükleme (ADR-0037): her satıra bir kod; yapıştırma veya CSV/TXT dosyası. Aynı kod (bu veya
 * başka ilanda) ikinci kez eklenmez; sonuçta eklenen, tekrar eden ve geçersiz satırlar yazılır.
 */
export function CodeUploadForm({
  listingId,
  maxLines,
}: {
  readonly listingId: string;
  readonly maxLines: number;
}) {
  const t = useTranslations('web.digital.codes');
  const [state, action] = useActionState(
    uploadCodesAction.bind(null, listingId),
    IDLE as FormState<CodeUploadResult>,
  );
  return (
    <Card className="flex flex-col gap-3" data-testid="code-upload">
      <h2 className="font-semibold">{t('uploadTitle')}</h2>
      <form action={action} className="flex flex-col gap-3">
        <Field id="codes-text" label={t('paste')} hint={t('pasteHint', { max: maxLines })}>
          <Textarea
            name="codes"
            rows={6}
            className="font-mono"
            spellCheck={false}
            autoComplete="off"
            {...fieldAria('codes-text', undefined, t('pasteHint', { max: maxLines }))}
            data-testid="codes-text"
          />
        </Field>
        <div className="flex flex-col gap-1">
          <label htmlFor="codes-file" className="text-sm font-medium">
            {t('file')}
          </label>
          <input
            id="codes-file"
            name="file"
            type="file"
            accept=".csv,.txt,text/csv,text/plain"
            className="text-sm"
            data-testid="codes-file"
          />
        </div>
        <FormAlert state={state} />
        <SubmitButton className="self-start" data-testid="codes-submit">
          {t('upload')}
        </SubmitButton>
      </form>
    </Card>
  );
}
