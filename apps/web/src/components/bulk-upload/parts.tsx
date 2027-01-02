'use client';

import type { FormState } from '@argus/bff';
import { Card } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Excel ekranlarının numaralı adımı. */
export function Step({
  number,
  title,
  children,
}: {
  readonly number: number;
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <Card className="flex flex-col gap-4">
      <h2 className="flex items-center gap-3 text-lg font-semibold">
        <span
          aria-hidden
          className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground"
        >
          {number}
        </span>
        {title}
      </h2>
      {children}
    </Card>
  );
}

/** API'den base64 gelen Excel dosyasını indirir. */
export function downloadSheet({ name, file }: { readonly name: string; readonly file: string }) {
  const bytes = Uint8Array.from(atob(file), (char) => char.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: XLSX }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // İndirme başlamadan adres silinmesin.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Sunucu işleminin sonucu; hata ve kopan bağlantı sayfayı düşürmez, mesajı yazılır. */
export function useAttempt() {
  const tCommon = useTranslations('common.errors');
  const [error, setError] = useState<string | null>(null);
  const attempt = async <T,>(task: Promise<FormState<T>>): Promise<T | null> => {
    setError(null);
    try {
      const state = await task;
      if (state.status !== 'error' && state.data !== undefined) return state.data;
      setError(state.message ?? tCommon('unavailable'));
    } catch {
      setError(tCommon('unavailable'));
    }
    return null;
  };
  return { error, setError, attempt };
}
