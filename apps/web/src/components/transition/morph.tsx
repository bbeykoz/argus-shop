'use client';

import {
  createContext,
  useContext,
  useState,
  useSyncExternalStore,
  ViewTransition,
  type ReactNode,
} from 'react';
import { Link } from '../../i18n/navigation';
import { createMorphStore, morphName, type MorphKind } from '../../lib/morph-store';

const store = createMorphStore(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);

interface Source {
  readonly name: string;
  /** Kartın bu sayfadaki kimliği: aynı ilanın iki kartı birbirinden ayrılır. */
  readonly token: object;
}

const Scope = createContext<Source | null>(null);

/**
 * Kapaktan sayfaya geçiş (giydirme son, ADR-0110): kart `MorphScope` ile sarılır, bağlantısı
 * `MorphLink`, kapağı `MorphSource` olur. Tıklanan kapak açılan sayfadaki `MorphTarget` yerine
 * uçar. Tarayıcı desteklemiyorsa sayfa bildiğimiz gibi açılır.
 */
export function MorphScope({
  kind,
  id,
  children,
}: {
  readonly kind: MorphKind;
  readonly id: string;
  readonly children: ReactNode;
}) {
  const [token] = useState(() => ({}));
  return <Scope value={{ name: morphName(kind, id), token }}>{children}</Scope>;
}

export type MorphHref =
  | { readonly pathname: '/listing/[slug]'; readonly params: { readonly slug: string } }
  | { readonly pathname: '/[...path]'; readonly params: { readonly path: string[] } };

export function MorphLink({
  href,
  prefetch,
  className,
  children,
  ...rest
}: {
  readonly href: MorphHref;
  readonly prefetch?: false;
  readonly className?: string;
  readonly children: ReactNode;
  readonly 'aria-label'?: string;
  readonly 'data-testid'?: string;
  readonly 'data-row-target'?: boolean;
  readonly 'data-bold'?: 'true' | undefined;
}) {
  const source = useContext(Scope);
  return (
    <Link
      {...rest}
      href={href}
      prefetch={prefetch}
      className={className}
      onClick={(event) => {
        if (source) store.click(event, source.token);
      }}
    >
      {children}
    </Link>
  );
}

const idle = () => false;

/** Kartın kapağı; tek bir öğe sarar. */
export function MorphSource({ children }: { readonly children: ReactNode }) {
  const source = useContext(Scope);
  const active = useSyncExternalStore(
    store.subscribe,
    () => source !== null && store.isActive(source.token),
    idle,
  );
  return (
    <ViewTransition name={active && source ? source.name : 'auto'} share="morph" default="none">
      {children}
    </ViewTransition>
  );
}

/** Açılan sayfadaki büyük görsel; tek bir öğe sarar. */
export function MorphTarget({
  kind,
  id,
  children,
}: {
  readonly kind: MorphKind;
  readonly id: string;
  readonly children: ReactNode;
}) {
  return (
    <ViewTransition name={morphName(kind, id)} share="morph" default="none">
      {children}
    </ViewTransition>
  );
}
