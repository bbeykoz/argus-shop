'use client';

import type { FormState } from '@argus/bff';
import { Alert, Button } from '@argus/ui';
import { useState, useTransition } from 'react';
import type { TransparencyExport } from '../../lib/transparency';

/** base64 dosyayı tarayıcıda indirir (bağlantı tıklaması; adres çubuğu değişmez). */
function save(file: TransparencyExport) {
  const bytes = Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: file.contentType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = file.fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Excel indirme düğmesi (ADR-0065). */
export function ExportButton({
  action,
  label,
}: {
  readonly action: () => Promise<FormState<TransparencyExport>>;
  readonly label: string;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const result = await action();
              if (result.status === 'success' && result.data) {
                setError(null);
                save(result.data);
              } else {
                setError(result.message ?? null);
              }
            })
          }
          data-testid="transparency-export"
        >
          {label}
        </Button>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </div>
  );
}
