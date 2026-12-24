export interface Payment {
  /** When it is due, counted in payment periods from today. */
  period: number;
  amount: number;
}

/** What the payments are worth today if money costs `ratePerPeriod` each period. */
function presentValue(payments: Payment[], ratePerPeriod: number): number {
  return payments.reduce((sum, payment) => sum + payment.amount / (1 + ratePerPeriod) ** payment.period, 0);
}

/**
 * The yearly rate at which the payments exactly repay what you received (the "actuarial method" in
 * Regulation Z, Appendix J). Returns null when the payments never add up to what you received.
 */
export function yearlyRate(received: number, payments: Payment[], periodsPerYear: number): number | null {
  const paid = payments.reduce((sum, payment) => sum + payment.amount, 0);
  if (received <= 0 || paid < received - 0.005 * payments.length) return null;
  if (paid <= received + 0.005 * payments.length) return 0;

  let low = 0;
  let high = 1;
  while (presentValue(payments, high) > received) {
    high *= 2;
    if (high > 1e6) return null;
  }
  for (let step = 0; step < 100; step++) {
    const middle = (low + high) / 2;
    if (presentValue(payments, middle) > received) low = middle;
    else high = middle;
  }
  return high * periodsPerYear * 100;
}

export const toCents = (dollars: number) => Math.round(dollars * 100) / 100;

/** The level payment for a loan, rounded to the cent. */
export function levelPayment(borrowed: number, yearlyPercent: number, count: number, periodsPerYear = 12): number {
  const rate = yearlyPercent / 100 / periodsPerYear;
  return toCents(rate === 0 ? borrowed / count : (borrowed * rate) / (1 - (1 + rate) ** -count));
}
