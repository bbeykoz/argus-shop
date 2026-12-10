'use client';

import { Alert, Button, Card, Field, fieldAria, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useState, useTransition, type ChangeEvent } from 'react';
import { IDLE, type FormState } from '@argus/bff';
import { deliverManualAction, uploadProofAction } from '../../server/actions/digital';
import { FormAlert, SubmitButton } from '../form-parts';

const PROOF_TYPES = 'image/jpeg,image/png,image/webp';

interface Proof {
  readonly key: string;
  readonly name: string;
}

/**
 * Satıcının elle teslimi (ADR-0039): not zorunlu (oyun içi işlem kaydı, teslim edilen karakter),
 * ekran görüntüleri isteğe bağlı. Görseller seçilince tek tek yüklenir; teslimde anahtarları gider.
 */
export function ManualDeliveryForm({
  orderId,
  maxProofs,
}: {
  readonly orderId: string;
  readonly maxProofs: number;
}) {
  const t = useTranslations('web.digital.deliver');
  const [state, action] = useActionState(
    deliverManualAction.bind(null, orderId),
    IDLE as FormState,
  );
  const [proofs, setProofs] = useState<readonly Proof[]>([]);
  const [uploadError, setUploadError] = useState<string | undefined>();
  const [uploading, startUpload] = useTransition();
  const error = state.fields?.note;

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])].slice(0, maxProofs - proofs.length);
    event.target.value = '';
    if (files.length === 0) return;
    startUpload(async () => {
      for (const file of files) {
        const form = new FormData();
        form.set('proof', file);
        const result = await uploadProofAction(orderId, form);
        if (result.status === 'success' && result.data) {
          const key = result.data.key;
          setProofs((current) => [...current, { key, name: file.name }]);
          setUploadError(undefined);
        } else {
          setUploadError(result.message);
          return;
        }
      }
    });
  };

  return (
    <Card className="flex flex-col gap-3" data-testid="manual-delivery-form">
      <h2 className="font-semibold">{t('title')}</h2>
      <p className="text-sm text-muted-foreground">{t('hint')}</p>
      <form action={action} className="flex flex-col gap-3">
        <Field id="delivery-note" label={t('note')} hint={t('noteHint')} error={error}>
          <Textarea
            name="note"
            rows={4}
            minLength={2}
            maxLength={1000}
            required
            defaultValue={state.values?.note}
            {...fieldAria('delivery-note', error, t('noteHint'))}
            data-testid="delivery-note"
          />
        </Field>
        <div className="flex flex-col gap-2">
          <label htmlFor="proof-input" className="text-sm font-medium">
            {t('proofs', { max: maxProofs })}
          </label>
          <input
            id="proof-input"
            type="file"
            accept={PROOF_TYPES}
            multiple
            onChange={pick}
            disabled={uploading || proofs.length >= maxProofs}
            className="text-sm"
            data-testid="proof-input"
          />
          {proofs.length > 0 ? (
            <ul className="flex flex-col gap-1 text-sm" data-testid="proof-list">
              {proofs.map((proof) => (
                <li key={proof.key} className="flex items-center justify-between gap-2">
                  <span className="truncate">{proof.name}</span>
                  <input type="hidden" name="proofKey" value={proof.key} />
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setProofs((current) => current.filter((p) => p.key !== proof.key))
                    }
                  >
                    {t('removeProof')}
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          {uploading ? <p className="text-xs text-muted-foreground">{t('uploading')}</p> : null}
          {uploadError ? <Alert tone="danger">{uploadError}</Alert> : null}
        </div>
        <FormAlert state={state} />
        <SubmitButton variant="trust" disabled={uploading} data-testid="deliver-submit">
          {t('submit')}
        </SubmitButton>
      </form>
    </Card>
  );
}
