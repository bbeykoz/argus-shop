'use client';

import { Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { deleteCodeAction } from '../../server/actions/digital';

/** Satılmamış kodu siler (yanlış yükleme); hata satırda gösterilir. */
export function DeleteCodeButton({
  listingId,
  codeId,
}: {
  readonly listingId: string;
  readonly codeId: string;
}) {
  const t = useTranslations('web.digital.codes');
  const [error, setError] = useState<string | undefined>();
  const [pending, start] = useTransition();
  return (
    <span className="flex items-center gap-2">
      {error ? <span className="text-xs text-danger">{error}</span> : null}
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await deleteCodeAction(listingId, codeId);
            setError(result.status === 'error' ? result.message : undefined);
          })
        }
        data-testid="code-delete"
      >
        {t('delete')}
      </Button>
    </span>
  );
}
