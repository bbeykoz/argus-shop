import { Card } from '@argus/ui';
import type { ReactNode } from 'react';

/** Giriş/kayıt gibi tek kartlık sayfalar. */
export function AuthShell({
  title,
  subtitle,
  children,
}: {
  readonly title: ReactNode;
  readonly subtitle?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col gap-6 px-4 py-12">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">{title}</h1>
        {subtitle ? <p className="text-sm text-muted-foreground">{subtitle}</p> : null}
      </div>
      <Card className="flex flex-col gap-4">{children}</Card>
    </div>
  );
}

/** Hesap sayfalarındaki bölüm kartı. */
export function Section({
  title,
  description,
  children,
  id,
}: {
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly children: ReactNode;
  readonly id?: string;
}) {
  return (
    <Card className="flex flex-col gap-4" id={id}>
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">{title}</h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </Card>
  );
}
