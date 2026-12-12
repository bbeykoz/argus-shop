'use client';

import type { ListingStatus } from '@argus/types';
import { Alert, Button, buttonVariants, Card } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { Link, useRouter } from '../../i18n/navigation';
import type { FormState } from '@argus/bff';
import { stepForField, type WizardStep } from '../../lib/listing-wizard';
import { publishListingAction, type ListingResult } from '../../server/actions/listings';
import type { StepContext } from './step-nav';

const PUBLISHABLE: readonly ListingStatus[] = ['DRAFT', 'REJECTED', 'EXPIRED'];
const KNOWN_FIELDS = [
  'categoryId',
  'title',
  'description',
  'photos',
  'priceMinor',
  'placeId',
  'neighborhood',
  'delivery',
  'safePayment',
] as const;

/**
 * Önizlemenin altındaki yayınlama. Telefon doğrulanmamışsa (KYC 1) önce doğrulama istenir.
 * Yayın engellenirse eksikler, düzeltileceği adımın bağlantısıyla listelenir.
 */
export function PublishPanel({
  context,
  status,
  phoneVerified,
  attributeNames,
}: {
  readonly context: StepContext;
  readonly status: ListingStatus;
  readonly phoneVerified: boolean;
  readonly attributeNames: Readonly<Record<string, string>>;
}) {
  const t = useTranslations('web.wizard.publish');
  const tFields = useTranslations('web.wizard.fields');
  const router = useRouter();
  const [pending, start] = useTransition();
  const [state, setState] = useState<FormState<ListingResult>>({ status: 'idle' });

  if (!PUBLISHABLE.includes(status)) {
    return (
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{t('savedLive')}</p>
        <Link href="/account/listings" className={buttonVariants()}>
          {t('done')}
        </Link>
      </Card>
    );
  }

  const publish = () =>
    start(async () => {
      const result = await publishListingAction(context.listingId);
      setState(result);
      if (result.status !== 'error') {
        router.push({
          pathname: '/account/listings',
          query: { published: result.data?.status ?? 'ACTIVE' },
        });
      }
    });

  const label = (field: string) => {
    if (field.startsWith('attributes.')) {
      return attributeNames[field.slice('attributes.'.length)] ?? tFields('attributes');
    }
    return (KNOWN_FIELDS as readonly string[]).includes(field)
      ? tFields(field as (typeof KNOWN_FIELDS)[number])
      : tFields('other');
  };
  const issues = [...new Map((state.data?.issues ?? []).map((i) => [i.field, i])).values()];

  return (
    <Card className="flex flex-col gap-4">
      {!phoneVerified ? (
        <Alert tone="warning" data-testid="publish-needs-phone">
          <p>{t('needsPhone')}</p>
          <Link href="/account/phone" className="font-semibold underline">
            {t('verifyPhone')}
          </Link>
        </Alert>
      ) : null}
      {state.status === 'error' ? (
        <Alert tone="danger" data-testid="publish-error">
          <p className="font-semibold">{state.message}</p>
          {state.data?.quota ? (
            <Link
              href="/account/store"
              className="mt-1 inline-block underline"
              data-testid="publish-quota-store"
            >
              {t('quotaStore')}
            </Link>
          ) : null}
          {issues.length > 0 ? (
            <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
              {issues.map((issue) => {
                const target: WizardStep = stepForField(issue.field);
                return (
                  <li key={issue.field}>
                    <Link
                      href={{
                        pathname: '/post-listing/[id]',
                        params: { id: context.listingId },
                        query: { step: context.steps.includes(target) ? target : 'details' },
                      }}
                      className="underline"
                    >
                      {label(issue.field)}
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </Alert>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{t('hint')}</p>
        <Button
          variant="trust"
          size="lg"
          onClick={publish}
          disabled={pending || !phoneVerified}
          aria-busy={pending}
          data-testid="publish"
        >
          {status === 'DRAFT' ? t('publish') : t('republish')}
        </Button>
      </div>
    </Card>
  );
}
