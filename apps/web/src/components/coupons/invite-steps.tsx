import { getTranslations } from 'next-intl/server';

const STEPS = ['share', 'shop', 'win'] as const;

/** Davetin üç adımı; koyu pano üzerinde kullanılır. */
export async function InviteSteps({ days }: { readonly days: number }) {
  const t = await getTranslations('web.invites.steps');
  return (
    <ol className="grid gap-3 sm:grid-cols-3">
      {STEPS.map((step, index) => (
        <li key={step} className="flex items-start gap-3 rounded-2xl bg-black/30 p-3">
          <span
            className="flex size-7 shrink-0 items-center justify-center rounded-full bg-white text-sm font-black text-black"
            aria-hidden
          >
            {index + 1}
          </span>
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-bold">{t(`${step}.title`)}</span>
            <span className="text-xs text-white/80">{t(`${step}.text`, { days })}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
