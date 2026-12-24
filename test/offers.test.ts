import { describe, expect, test } from "vitest";
import { compareOffers } from "../src/offers/compare.ts";
import { type Cost, costOf, type Offer } from "../src/offers/cost.ts";
import { EXAMPLES } from "../src/offers/examples.ts";

const offer = (kind: Offer["kind"], values: Offer["values"], more: Partial<Offer> = {}): Offer => ({ name: kind, kind, values, ...more });
function cost(o: Offer): Cost {
  const result = costOf(o);
  if (!result.ok) throw new Error(`${result.problem} ${result.missing.join(", ")}`);
  return result.cost;
}
const car = { price: 25000, taxAndFees: 0, months: 60 };

describe("what each kind of offer costs", () => {
  test("a car loan", () => {
    const result = cost(offer("loan", { price: 20000, discount: 1000, taxAndFees: 1500, dueToday: 2500, rate: 7, months: 60 }));
    // $18,000 at 7% for 60 months is $356.42 a month.
    expect(result).toMatchObject({ payment: 356.42, total: 23885.2, cashPrice: 20500, extra: 3385.2, yearlyRate: 7, ending: "own" });
  });

  test("works out the rate from a quoted payment", () => {
    expect(cost(offer("loan", { ...car, price: 18000, payment: 356.42 })).yearlyRate).toBeCloseTo(7, 1);
  });

  test("a fee taken out of a personal loan raises the real rate", () => {
    const result = cost(offer("cash-loan", { amount: 5000, upfrontFee: 300, rate: 12, months: 36 }));
    expect(result).toMatchObject({ payment: 166.07, total: 5978.52, cashPrice: 4700, extra: 1278.52 });
    expect(result.yearlyRate!).toBeGreaterThan(16);
    expect(result.yearlyRate!).toBeLessThan(17);
  });

  test("a payday loan", () => {
    expect(cost(offer("payday", { amount: 100, fee: 15, days: 14 }))).toMatchObject({ total: 115, extra: 15 });
    expect(cost(offer("payday", { amount: 100, fee: 15, days: 14 })).yearlyRate).toBeCloseTo(391.07, 2);
  });

  test("rent-to-own", () => {
    const result = cost(offer("installments", { price: 900, payment: 90, count: 18 }));
    expect(result.total).toBe(1620);
    expect(result.yearlyRate).toBeCloseTo(84.98, 1);
    expect(result.warnings.join(" ")).toMatch(/1\.8 times the cash price/);
  });

  test("pay in 4 with no fees is free", () => {
    expect(cost(offer("installments", { price: 200, dueToday: 50, payment: 50, count: 3 }, { every: "two-weeks" }))).toMatchObject({ total: 200, extra: 0, yearlyRate: 0 });
  });

  test("a lease counts the first payment once, and ends with nothing or with the car", () => {
    const values = { price: 32000, dueToday: 3000, payment: 389, months: 36, endFee: 395, buyout: 19200 };
    expect(cost(offer("lease", values))).toMatchObject({ total: 3000 + 35 * 389 + 395, ending: "return", extra: null, yearlyRate: null });
    const kept = cost(offer("lease", values, { keep: true }));
    expect(kept).toMatchObject({ total: 3000 + 35 * 389 + 19200, ending: "own" });
    expect(kept.yearlyRate!).toBeGreaterThan(4);
    expect(kept.yearlyRate!).toBeLessThan(8);
  });
});

describe("warnings", () => {
  const warnings = (values: Offer["values"]) => cost(offer("loan", { ...car, price: 18000, rate: 7, ...values })).warnings.join(" ");
  test("a quoted payment that is too high for the rate", () => {
    expect(warnings({ payment: 389 })).toMatch(/should be about \$356\.42.*\$389.*adds \$1,954\.80/);
  });
  test("a quoted payment that is too low for the rate", () => expect(warnings({ payment: 320 })).toMatch(/larger payment at the end/));
  test("a small rounding difference is fine", () => expect(warnings({ payment: 357 })).toBe(""));
  test("a very long loan", () => expect(warnings({ months: 84 })).toMatch(/84 months/));
});

describe("incomplete or impossible offers", () => {
  test("says what is missing instead of guessing", () => {
    expect(costOf(offer("loan", { price: 20000 }))).toMatchObject({ ok: false, missing: ["Length", "Yearly rate or monthly payment"] });
    expect(costOf(offer("lease", { dueToday: 0, payment: 300, months: 36 }, { keep: true }))).toMatchObject({ missing: ["Price to buy it at the end"] });
  });
  test("asks about tax and fees when they are left out", () => {
    expect(costOf(offer("loan", { price: 20000, rate: 5, months: 60 })).ask[0]).toMatch(/full price with tax/);
    expect(costOf(offer("loan", { ...car, rate: 5 })).ask.join()).not.toMatch(/full price with tax/);
  });
  test.each([
    offer("loan", { ...car, rate: 5, dueToday: 25000 }),
    offer("loan", { ...car, rate: -1 }),
    offer("loan", { ...car, rate: Number.NaN }),
    offer("loan", { ...car, rate: 5, months: 12.5 }),
    offer("loan", { ...car, payment: 100 }),
    offer("cash-loan", { amount: 500, upfrontFee: 500, rate: 5, months: 12 }),
    offer("installments", { price: 900, payment: 10, count: 10 }),
    offer("payday", { amount: 0, fee: 15, days: 14 }),
  ])("refuses impossible numbers", (bad) => {
    const result = costOf(bad);
    expect(result.ok === false && result.problem).toBeTruthy();
  });
});

describe("comparing", () => {
  test("$4,000 off beats 0%, up to about 7.1%", () => {
    const { verdict, rows } = compareOffers(EXAMPLES[0]!.offers);
    expect(verdict).toMatchObject({ type: "cheapest", winner: 1, runnerUp: 0, saving: 346.8 });
    expect(verdict.type === "cheapest" && verdict.breakEvenRate).toBeCloseTo(7.08, 1);
    expect(rows[0]).toMatchObject({ lostDiscount: 4000 });
    expect(rows[0]!.rateWithLostDiscount).toBeCloseTo(7.08, 1);
    expect(rows[1]!.lostDiscount).toBe(0);
  });

  test("the break-even rate really is where the two totals meet", () => {
    const [free, rebate] = EXAMPLES[0]!.offers as [Offer, Offer];
    const { verdict } = compareOffers([free, rebate]);
    const breakEven = verdict.type === "cheapest" ? verdict.breakEvenRate! : 0;
    const at = (rate: number) => compareOffers([free, { ...rebate, values: { ...rebate.values, rate } }]).verdict;
    expect(at(breakEven - 0.05)).toMatchObject({ winner: 1 });
    expect(at(breakEven + 0.05)).toMatchObject({ winner: 0 });
  });

  test("doesn't pick a cheapest when you own one and return the other", () => {
    const lease = offer("lease", { price: 25000, dueToday: 2000, payment: 300, months: 36, endFee: 300 });
    expect(compareOffers([lease, offer("loan", { ...car, rate: 5 })]).verdict).toMatchObject({ type: "not-alike", reason: "ending" });
  });

  test("compares different amounts by rate, not by total", () => {
    const small = offer("cash-loan", { amount: 3000, rate: 20, months: 24 });
    const large = offer("cash-loan", { amount: 8000, rate: 9, months: 24 });
    expect(compareOffers([small, large]).verdict).toEqual({ type: "not-alike", reason: "amount", lowestRate: 1 });
  });

  test("waits for two complete offers, and calls equal offers equal", () => {
    const loan = offer("loan", { ...car, rate: 5 });
    expect(compareOffers([loan, offer("loan", {})]).verdict).toEqual({ type: "waiting" });
    expect(compareOffers([loan, loan]).verdict).toEqual({ type: "same" });
  });

  test("every example gives a clear answer", () => {
    for (const example of EXAMPLES) expect(compareOffers(example.offers).verdict.type, example.label).toBe("cheapest");
  });
});
