import { type Cost, costOf, type Offer, type Result } from "./cost.ts";
import { toCents, yearlyRate } from "./rate.ts";

export interface Row {
  name: string;
  result: Result;
  /**
   * The yearly rate once you count a discount this offer makes you give up. A 0% loan that costs you a $4,000 rebate
   * isn't free: this is what it works out to.
   */
  rateWithLostDiscount: number | null;
  lostDiscount: number;
}

export type Verdict =
  | { type: "waiting" }
  | {
      type: "cheapest";
      winner: number;
      runnerUp: number;
      saving: number;
      /** The winner stays cheaper than the runner-up until its yearly rate reaches this. */
      breakEvenRate: number | null;
      /** How much more (or less, when negative) the winner's monthly payment is. */
      monthlyDifference: number | null;
    }
  | { type: "same" }
  | { type: "not-alike"; reason: "ending" | "amount"; lowestRate: number | null };

const near = (a: number, b: number) => Math.abs(a - b) <= 0.01 * Math.max(a, b);

/** The price before any discount, so a rebate doesn't make two offers for one car look like different cars. */
function itemPrice(offer: Offer, cost: Cost): number | null {
  if (cost.ending === "repaid") return cost.cashPrice;
  return offer.values.price ?? null;
}

export function compareOffers(offers: Offer[]): { rows: Row[]; verdict: Verdict } {
  const results = offers.map((offer) => ({ offer, result: costOf(offer) }));
  const ready = results.flatMap(({ offer, result }, index) => (result.ok ? [{ index, offer, cost: result.cost }] : []));

  const owned = ready.filter(({ cost }) => cost.ending === "own" && cost.cashPrice !== null);
  const samePrice = (a: (typeof ready)[number], b: (typeof ready)[number]) => {
    const [first, second] = [itemPrice(a.offer, a.cost), itemPrice(b.offer, b.cost)];
    return first === null || second === null || near(first, second);
  };

  const rows = results.map(({ offer, result }, index): Row => {
    const plain: Row = { name: offer.name, result, rateWithLostDiscount: null, lostDiscount: 0 };
    const self = ready.find((entry) => entry.index === index);
    if (!self || self.cost.ending !== "own" || self.cost.cashPrice === null || self.cost.financed === null) return plain;
    const best = Math.min(...owned.filter((other) => samePrice(self, other)).map((other) => other.cost.cashPrice!));
    const lostDiscount = toCents(self.cost.cashPrice - best);
    if (lostDiscount < 1) return plain;
    return { ...plain, lostDiscount, rateWithLostDiscount: yearlyRate(self.cost.financed - lostDiscount, self.cost.payments, self.cost.periodsPerYear) };
  });

  if (ready.length < 2) return { rows, verdict: { type: "waiting" } };

  const first = ready[0]!;
  const sameEnding = ready.every(({ cost }) => cost.ending === first.cost.ending);
  const sameAmount = ready.every((a) => ready.every((b) => samePrice(a, b)));
  if (!sameEnding || !sameAmount) {
    const rated = ready.filter(({ cost }) => cost.yearlyRate !== null);
    const lowest = rated.length === ready.length ? rated.reduce((a, b) => (b.cost.yearlyRate! < a.cost.yearlyRate! ? b : a)).index : null;
    return { rows, verdict: { type: "not-alike", reason: sameEnding ? "amount" : "ending", lowestRate: lowest } };
  }

  const [winner, runnerUp] = [...ready].sort((a, b) => a.cost.total - b.cost.total) as [(typeof ready)[number], (typeof ready)[number]];
  const saving = toCents(runnerUp.cost.total - winner.cost.total);
  if (saving < 1) return { rows, verdict: { type: "same" } };

  const { cost, offer } = winner;
  const rateDriven = (offer.kind === "loan" || offer.kind === "cash-loan") && (offer.values.payment ?? null) === null;
  const evenPayment = (runnerUp.cost.total - cost.dueToday) / cost.paymentCount;
  const borrowed = offer.kind === "cash-loan" ? offer.values.amount! : cost.financed!;
  const bothMonthly = cost.periodsPerYear === 12 && runnerUp.cost.periodsPerYear === 12;
  return {
    rows,
    verdict: {
      type: "cheapest",
      winner: winner.index,
      runnerUp: runnerUp.index,
      saving,
      breakEvenRate: rateDriven
        ? yearlyRate(borrowed, Array.from({ length: cost.paymentCount }, (_, i) => ({ period: i + 1, amount: evenPayment })), 12)
        : null,
      monthlyDifference: bothMonthly ? toCents(cost.payment - runnerUp.cost.payment) : null,
    },
  };
}
