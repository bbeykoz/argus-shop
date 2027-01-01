/** Takas masası (ADR-0148): iki ilan arasındaki fark ve farkı ödeyen. */
export type SwapPayer = 'ME' | 'THEM' | null;

export interface SwapBalance {
  readonly amountMinor: number;
  readonly payer: SwapPayer;
}

/** Karşı ilan pahalıysa farkı ben, benimki pahalıysa karşı taraf öder. */
export function swapBalance(theirsMinor: number, mineMinor: number): SwapBalance {
  const difference = theirsMinor - mineMinor;
  return {
    amountMinor: Math.abs(difference),
    payer: difference > 0 ? 'ME' : difference < 0 ? 'THEM' : null,
  };
}

/** Terazinin en büyük eğimi (derece). */
const MAX_TILT = 14;

/** Eğim: eksi değer karşı tarafın kefesini indirir. Farkı kapatan para eksik kefeye konur. */
export function swapTilt(theirsMinor: number, mineMinor: number, balance: SwapBalance): number {
  const cash = (payer: SwapPayer) => (balance.payer === payer ? balance.amountMinor : 0);
  const theirs = theirsMinor + cash('THEM');
  const mine = mineMinor + cash('ME');
  const largest = Math.max(theirs, mine);
  if (largest <= 0) return 0;
  const tilt = ((mine - theirs) / largest) * MAX_TILT * 2;
  return Math.round(Math.min(MAX_TILT, Math.max(-MAX_TILT, tilt)) * 10) / 10;
}
