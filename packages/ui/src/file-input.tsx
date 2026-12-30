'use client';

import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { cn } from './cn.js';

export interface FileInputProps extends Omit<ComponentProps<'input'>, 'type' | 'ref'> {
  /** Düğme yazısı: "Dosya seç". */
  readonly chooseLabel: string;
  /** Dosya seçilmemişken yanındaki yazı. */
  readonly emptyLabel: string;
}

/**
 * Dosya alanı (göze çarpanlar 2): tarayıcının ham "Choose File" düğmesi yerine sitenin dilinde ve
 * görünümünde bir kutu. Gerçek alan kutunun üstünde saydam durur: tıklama, sürükleyip bırakma,
 * klavye, zorunluluk uyarısı ve ekran okuyucu tarayıcının kendisinindir.
 */
export function FileInput({
  chooseLabel,
  emptyLabel,
  className,
  onChange,
  ...props
}: FileInputProps) {
  const input = useRef<HTMLInputElement>(null);
  const [names, setNames] = useState<readonly string[]>([]);
  const read = () => setNames([...(input.current?.files ?? [])].map((file) => file.name));

  // Gönderilen form sıfırlanınca ad da silinir (sıfırlama olaydan hemen sonra uygulanır).
  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const reset = () => setNames([]);
    form.addEventListener('reset', reset);
    return () => form.removeEventListener('reset', reset);
  }, []);

  return (
    <div className={cn('relative', className)}>
      <input
        ref={input}
        type="file"
        className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        onChange={(event) => {
          onChange?.(event);
          // Dosyayı hemen yükleyen alan kendini boşaltır: ad, işleyiciden sonra okunur.
          read();
        }}
        {...props}
      />
      <div
        aria-hidden
        className="flex min-h-11 items-center gap-3 rounded-md border border-dashed border-input bg-card p-1.5 text-sm transition peer-hover:border-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-disabled:opacity-60 peer-aria-invalid:border-danger"
      >
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded bg-muted px-3 py-1.5 font-semibold">
          <svg
            viewBox="0 0 20 20"
            width={16}
            height={16}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M10 13V4" />
            <path d="M6.5 7.5 10 4l3.5 3.5" />
            <path d="M4 13v3h12v-3" />
          </svg>
          {chooseLabel}
        </span>
        <span
          className={cn('min-w-0 truncate', names.length === 0 && 'text-muted-foreground')}
          data-file-names
        >
          {names.length > 0 ? names.join(', ') : emptyLabel}
        </span>
      </div>
    </div>
  );
}
