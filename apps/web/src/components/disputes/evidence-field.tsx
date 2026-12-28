'use client';

import { Alert, Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, useTransition, type ChangeEvent } from 'react';
import {
  EVIDENCE_ACCEPT,
  evidenceMaxBytes,
  evidenceProblem,
  megabytes,
  type EvidenceLimits,
} from '../../lib/disputes';
import { FilePicker } from '../file-picker';
import { uploadEvidenceAction } from '../../server/actions/disputes';

interface Uploaded {
  readonly key: string;
  readonly name: string;
}

/**
 * Kanıt seçici: dosyalar seçilince tür ve boyut denetlenir, tek tek yüklenir; formda yalnızca
 * anahtarlar (`uploadKey`) gider. Yükleme sürerken `onBusyChange(true)` ile gönderim kapatılır.
 */
export function EvidenceField({
  orderId,
  limits,
  required,
  onBusyChange,
}: {
  readonly orderId: string;
  readonly limits: EvidenceLimits;
  readonly required: boolean;
  readonly onBusyChange: (busy: boolean) => void;
}) {
  const t = useTranslations('web.disputes.evidence');
  const [files, setFiles] = useState<readonly Uploaded[]>([]);
  const [error, setError] = useState<string | undefined>();
  const [uploading, startUpload] = useTransition();

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = [...(event.target.files ?? [])].slice(0, limits.max - files.length);
    event.target.value = '';
    if (picked.length === 0) return;
    const problem = picked
      .map((file) => ({ file, problem: evidenceProblem(file, limits) }))
      .find((p) => p.problem !== null);
    if (problem) {
      setError(
        problem.problem === 'type'
          ? t('badType', { name: problem.file.name })
          : t('tooLarge', { name: problem.file.name }),
      );
      return;
    }
    onBusyChange(true);
    startUpload(async () => {
      for (const file of picked) {
        const form = new FormData();
        form.set('file', file);
        const result = await uploadEvidenceAction(orderId, form);
        if (result.status !== 'success' || !result.data) {
          setError(result.message);
          break;
        }
        const key = result.data.key;
        setFiles((current) => [...current, { key, name: file.name }]);
        setError(undefined);
      }
      onBusyChange(false);
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={`evidence-${orderId}`} className="text-sm font-medium">
        {t(required ? 'labelRequired' : 'label', { max: limits.max })}
      </label>
      <p className="text-xs text-muted-foreground">
        {t('hint', {
          image: megabytes(evidenceMaxBytes('IMAGE', limits)),
          video: megabytes(evidenceMaxBytes('VIDEO', limits)),
        })}
      </p>
      <FilePicker
        id={`evidence-${orderId}`}
        accept={EVIDENCE_ACCEPT}
        multiple
        onChange={pick}
        disabled={uploading || files.length >= limits.max}
        data-testid="evidence-input"
      />
      {files.length > 0 ? (
        <ul className="flex flex-col gap-1 text-sm" data-testid="evidence-list">
          {files.map((file) => (
            <li key={file.key} className="flex items-center justify-between gap-2">
              <span className="truncate">{file.name}</span>
              <input type="hidden" name="uploadKey" value={file.key} />
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setFiles((current) => current.filter((f) => f.key !== file.key))}
              >
                {t('remove')}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {uploading ? <p className="text-xs text-muted-foreground">{t('uploading')}</p> : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </div>
  );
}
