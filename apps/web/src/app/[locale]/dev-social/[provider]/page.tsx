import { isSocialProvider } from '@argus/types';
import { Alert } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { AuthShell } from '../../../../components/page-shell';
import { DevSocialForm } from '../../../../components/social/social-steps';
import { SOCIAL_LABELS } from '../../../../lib/social-cookie';

export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * Google / Apple onay ekranının geliştirme taklidi (ADR-0121): e-posta elle yazılır. Gerçek
 * sağlayıcıda bu sayfa kullanılmaz; geliştirme sağlayıcısı kapalıysa API kodu üretmez.
 */
export default async function DevSocialPage({
  params,
  searchParams,
}: PageProps<'/[locale]/dev-social/[provider]'>) {
  const { provider } = await params;
  const { state, nonce, challenge } = await searchParams;
  if (
    !isSocialProvider(provider) ||
    typeof state !== 'string' ||
    typeof nonce !== 'string' ||
    typeof challenge !== 'string'
  ) {
    notFound();
  }
  const t = await getTranslations('web.auth.social.dev');
  const label = { provider: SOCIAL_LABELS[provider] };
  return (
    <AuthShell title={t('title', label)}>
      <Alert tone="warning" data-testid="dev-social">
        {t('banner', label)}
      </Alert>
      <DevSocialForm provider={provider} state={state} nonce={nonce} challenge={challenge} />
    </AuthShell>
  );
}
