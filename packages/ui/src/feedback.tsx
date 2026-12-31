import { cva, type VariantProps } from 'class-variance-authority';
import type { HTMLAttributes } from 'react';
import { cn } from './cn.js';

export const alertVariants = cva('rounded-lg border px-4 py-3 text-sm', {
  variants: {
    tone: {
      info: 'border-border bg-muted text-foreground',
      success: 'border-trust/30 bg-trust-muted text-foreground',
      warning: 'border-warning-foreground/20 bg-warning text-warning-foreground',
      danger: 'border-danger/30 bg-danger-muted text-foreground',
    },
  },
  defaultVariants: { tone: 'info' },
});

export interface AlertProps
  extends HTMLAttributes<HTMLDivElement>, VariantProps<typeof alertVariants> {}

/** Durum mesajı. Hata ve başarı ekran okuyucuya hemen okunur. */
export function Alert({ className, tone, role, ...props }: AlertProps) {
  const live = tone === 'danger' ? 'alert' : tone === 'success' ? 'status' : undefined;
  return <div role={role ?? live} className={cn(alertVariants({ tone }), className)} {...props} />;
}

export const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold',
  {
    variants: {
      tone: {
        neutral: 'bg-muted text-muted-foreground',
        trust: 'bg-trust-muted text-trust',
        accent: 'bg-accent-muted text-accent',
        primary: 'bg-primary text-primary-foreground',
        warning: 'bg-warning text-warning-foreground',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}

export interface AvatarProps {
  readonly name: string;
  readonly src?: string | null;
  readonly size?: number;
  readonly className?: string;
  /** Yanında ad zaten yazılıysa ekran okuyucu tekrar okumasın. */
  readonly decorative?: boolean;
}

/** Baş harflerin zemini: hepsi beyaz yazıyla en az 4,5:1 karşıtlıktadır. */
export const AVATAR_COLORS = [
  '#c2410c',
  '#a16207',
  '#15803d',
  '#0f766e',
  '#0369a1',
  '#1d4ed8',
  '#6d28d9',
  '#a21caf',
  '#be185d',
  '#b91c1c',
] as const;

/** Ada göre değişmeyen renk: kişiler listede ayırt edilir. */
export function avatarColor(name: string): string {
  let hash = 0;
  for (const char of name.trim()) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length]!;
}

/** Profil fotoğrafı; yoksa adın baş harfleri. */
export function Avatar({ name, src, size = 40, className, decorative }: AvatarProps) {
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toLocaleUpperCase() ?? '')
      .join('') || '?';
  const style = { width: size, height: size, fontSize: Math.round(size * 0.4) };
  const backgroundColor = avatarColor(name);
  return src ? (
    <img
      src={src}
      alt={decorative ? '' : name}
      width={size}
      height={size}
      style={style}
      className={cn('rounded-full object-cover', className)}
    />
  ) : (
    <span
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : name}
      aria-hidden={decorative ? true : undefined}
      style={{ ...style, backgroundColor }}
      className={cn(
        'inline-flex items-center justify-center rounded-full font-semibold text-white',
        className,
      )}
    >
      {initials}
    </span>
  );
}

/**
 * Argus işareti: tek göz (mitolojideki her şeyi gören Argus). `title` erişilebilir addır.
 */
export function LogoMark({ size = 32, title }: { size?: number; title: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label={title}>
      {/* Geçici logo (giydirme a): turuncu kare, açık göz, uzay grisi bebek. */}
      <rect width="32" height="32" rx="8" fill="var(--argus-primary)" />
      <path
        d="M4 16c3.2-5.4 7.3-8 12-8s8.8 2.6 12 8c-3.2 5.4-7.3 8-12 8s-8.8-2.6-12-8Z"
        fill="var(--argus-foreground)"
      />
      <circle cx="16" cy="16" r="5" fill="var(--argus-band)" />
      <circle cx="16" cy="16" r="2" fill="var(--argus-foreground)" />
    </svg>
  );
}
