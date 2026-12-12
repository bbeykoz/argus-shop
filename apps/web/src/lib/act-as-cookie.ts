import { ACT_AS } from './stores';

/**
 * Mağaza adına çalışma çerezi (Faz 8f, ADR-0058): çalışan bir mağazayı seçince yazılır; değeri
 * mağaza sahibinin genel kimliğidir. BFF yalnızca mağaza adına kullanılabilen API uçlarına
 * `X-Act-As` başlığını ekler. Yetki API'dedir; çerez yalnızca seçimdir.
 */
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export function actAsCookieName(secure: boolean): string {
  return secure ? '__Host-argus_act_as' : 'argus_act_as';
}

export function validActAs(value: string | undefined): string | undefined {
  return value && ACT_AS.test(value) ? value : undefined;
}

export function actAsCookie(secure: boolean, owner: string | null) {
  return {
    name: actAsCookieName(secure),
    value: owner ?? '',
    options: {
      httpOnly: true,
      secure,
      sameSite: 'lax' as const,
      path: '/',
      maxAge: owner ? MAX_AGE_SECONDS : 0,
    },
  };
}
