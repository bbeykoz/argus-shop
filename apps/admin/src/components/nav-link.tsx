'use client';

import { cn } from '@argus/ui';
import type { ReactNode } from 'react';
import { Link, usePathname } from '../i18n/navigation';

function linkClass(active: boolean) {
  return cn(
    'rounded-md px-3 py-1.5 text-sm font-medium',
    active ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
  );
}

/** Menü bağlantısı. `exact` değilse alt sayfalarda da etkin görünür. */
export function NavLink({
  href,
  exact = false,
  children,
}: {
  readonly href: string;
  readonly exact?: boolean;
  readonly children: ReactNode;
}) {
  const pathname = usePathname();
  const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link href={href} aria-current={active ? 'page' : undefined} className={linkClass(active)}>
      {children}
    </Link>
  );
}
