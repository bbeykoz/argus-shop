'use client';

import type { ReactNode } from 'react';

/** GET formu: seçim kutusu değişince gönderilir; metin kutusu düğme ya da Enter ile. */
export function AutoSubmitForm({
  action,
  children,
}: {
  readonly action: string;
  readonly children: ReactNode;
}) {
  return (
    <form
      method="get"
      action={action}
      role="search"
      className="flex flex-wrap items-center gap-2"
      onChange={(event) => {
        if (event.target instanceof HTMLSelectElement) event.currentTarget.requestSubmit();
      }}
      data-testid="list-search"
    >
      {children}
    </form>
  );
}
