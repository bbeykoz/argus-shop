import { Card } from '@argus/ui';
import type { ReactNode } from 'react';

/**
 * Giriş/kayıt gibi tek kartlık sayfalar. `panel` geniş ekranda formun yanında, telefonda altında
 * durur (görsel 2).
 */
export function AuthShell({
  title,
  subtitle,
  children,
  panel,
}: {
  readonly title: ReactNode;
  readonly subtitle?: ReactNode;
  readonly children: ReactNode;
  readonly panel?: ReactNode;
}) {
  const form = (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">{title}</h1>
        {subtitle ? <p className="text-sm text-muted-foreground">{subtitle}</p> : null}
      </div>
      <Card className="flex flex-col gap-4">{children}</Card>
    </div>
  );
  if (!panel) return <div className="mx-auto max-w-md px-4 py-12">{form}</div>;
  return (
    <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-10 lg:grid-cols-[minmax(0,1fr)_26rem] lg:py-14">
      <div className="mx-auto w-full max-w-md lg:order-last">{form}</div>
      {panel}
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
