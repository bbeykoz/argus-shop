'use client';

import { Alert, Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, useTransition, type ChangeEvent } from 'react';
import { megabytes } from '../../lib/disputes';
import { attachmentProblem, SUPPORT_ACCEPT, type AttachmentLimits } from '../../lib/support';
import { FilePicker } from '../file-picker';
import { uploadAttachmentAction } from '../../server/actions/support';

interface Uploaded {
  readonly key: string;
  readonly name: string;
}

/**
 * Destek eki seçici (görsel veya PDF): dosyalar seçilince denetlenir, tek tek yüklenir; formda
 * yalnızca anahtarlar (`uploadKey`) gider. Yükleme sürerken gönderim kapatılır.
 */
export function AttachmentField({
  id,
  limits,
  onBusyChange,
}: {
  readonly id: string;
  readonly limits: AttachmentLimits;
  readonly onBusyChange: (busy: boolean) => void;
}) {
  const t = useTranslations('web.support.attachments');
  const [files, setFiles] = useState<readonly Uploaded[]>([]);
  const [error, setError] = useState<string | undefined>();
  const [uploading, startUpload] = useTransition();

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = [...(event.target.files ?? [])].slice(0, limits.max - files.length);
    event.target.value = '';
    if (picked.length === 0) return;
    const bad = picked
      .map((file) => ({ file, problem: attachmentProblem(file, limits) }))
      .find((p) => p.problem !== null);
    if (bad) {
      setError(
        bad.problem === 'type'
          ? t('badType', { name: bad.file.name })
          : t('tooLarge', { name: bad.file.name }),
      );
      return;
    }
    onBusyChange(true);
    startUpload(async () => {
      for (const file of picked) {
        const form = new FormData();
        form.set('file', file);
        const result = await uploadAttachmentAction(form);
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

  if (limits.max === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        {t('label', { max: limits.max })}
      </label>
      <p className="text-xs text-muted-foreground">
        {t('hint', {
          image: megabytes(limits.imageMaxBytes),
          pdf: megabytes(limits.pdfMaxBytes),
        })}
      </p>
      <FilePicker
        id={id}
        accept={SUPPORT_ACCEPT}
        multiple
        onChange={pick}
        disabled={uploading || files.length >= limits.max}
        data-testid="support-attachment-input"
      />
      {files.length > 0 ? (
        <ul className="flex flex-col gap-1 text-sm" data-testid="support-attachment-list">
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
