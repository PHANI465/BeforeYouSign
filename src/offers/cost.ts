import { type Every, type Field, KINDS, type Kind, PERIODS_PER_YEAR } from "./fields.ts";
import { levelPayment, type Payment, toCents, yearlyRate } from "./rate.ts";

export interface Offer {
  name: string;
  kind: Kind;
  values: Record<string, number | null>;
  /** How often payments fall due. Only used by "installments". */
  every?: Every;
  /** For a lease: whether you plan to buy the item at the end. */
  keep?: boolean;
}

export interface Cost {
  /** Everything you hand over, from today to the last payment. */
  total: number;
  /** What the same thing costs without borrowing, when that is known. */
  cashPrice: number | null;
  /** The part of the total that pays for borrowing. */
  extra: number | null;
  dueToday: number;
  /** What you have the use of after today's payment: the amount being financed. */
  financed: number | null;
  payments: Payment[];
  periodsPerYear: number;
  payment: number;
  paymentCount: number;
  yearlyRate: number | null;
  months: number;
  /** What you have at the end: the thing itself, nothing, or a repaid cash loan. */
  ending: "own" | "return" | "repaid";
  warnings: string[];
}

export type Result = { ok: true; cost: Cost; ask: string[] } | { ok: false; missing: string[]; problem: string | null; ask: string[] };

export const money = (dollars: number) =>
  dollars.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: Number.isInteger(dollars) ? 0 : 2 });
export const percent = (value: number) =>
  `${value.toLocaleString("en-US", { maximumFractionDigits: value >= 100 ? 0 : value >= 20 ? 1 : 2 })}%`;

const level = (amount: number, count: number): Payment[] => Array.from({ length: count }, (_, i) => ({ period: i + 1, amount }));

/** The Military Lending Act's limit for service members. It covers payday and many other loans, but not car loans. */
const HIGH_RATE = 36;

export function costOf(offer: Offer): Result {
  const { fields, alwaysAsk } = KINDS[offer.kind];
  const value = (key: string) => offer.values[key] ?? null;
  const amount = (key: string) => value(key) ?? 0;

  const ask = [...fields.filter((field) => field.ask && value(field.key) === null && needed(offer, field)).map((field) => field.ask!), ...alwaysAsk];
  const fail = (problem: string | null, missing: string[] = []): Result => ({ ok: false, missing, problem, ask });

  for (const field of fields) {
    const given = value(field.key);
    if (given === null) continue;
    const whole = field.unit === "months" || field.unit === "days" || field.unit === "payments";
    if (!Number.isFinite(given) || given < 0 || given > field.max) return fail(`${field.label} doesn't look right.`);
    if (whole && (!Number.isInteger(given) || given < 1)) return fail(`${field.label} must be a whole number, 1 or more.`);
  }
  const missing = fields.filter((field) => field.required && value(field.key) === null).map((field) => field.label);
  const needsRate = (offer.kind === "loan" || offer.kind === "cash-loan") && value("rate") === null && value("payment") === null;
  if (needsRate) missing.push("Yearly rate or monthly payment");
  if (offer.kind === "lease" && offer.keep && value("buyout") === null) missing.push("Price to buy it at the end");
  if (missing.length > 0) return fail(null, missing);

  const warnings: string[] = [];
  const finish = (cost: Omit<Cost, "warnings" | "extra">): Result => {
    const extra = cost.cashPrice === null ? null : toCents(cost.total - cost.cashPrice);
    if (cost.yearlyRate !== null && cost.yearlyRate > HIGH_RATE) {
      warnings.push(`The real yearly rate is ${percent(cost.yearlyRate)}. For comparison, ${HIGH_RATE}% is the legal limit on payday and many other loans to service members.`);
    }
    if (cost.ending === "own" && cost.cashPrice && cost.total >= 1.5 * cost.cashPrice) {
      warnings.push(`You'd pay ${(cost.total / cost.cashPrice).toFixed(1)} times the cash price.`);
    }
    return { ok: true, cost: { ...cost, extra, total: toCents(cost.total), warnings }, ask };
  };

  switch (offer.kind) {
    case "loan":
    case "cash-loan": {
      const buying = offer.kind === "loan";
      const months = amount("months");
      const cashPrice = buying ? toCents(amount("price") - amount("discount") + amount("taxAndFees")) : amount("amount") - amount("upfrontFee");
      const dueToday = buying ? amount("dueToday") : 0;
      const borrowed = buying ? toCents(cashPrice - dueToday) : amount("amount");
      if (cashPrice <= 0 || borrowed <= 0) return fail(buying ? "There's nothing left to borrow after the discount and what you pay today." : "The fee is as large as the loan.");

      const stated = value("rate");
      const quotedPayment = value("payment");
      const expected = stated === null ? null : levelPayment(borrowed, stated, months);
      const payment = quotedPayment ?? expected!;
      if (payment * months < borrowed - 0.005 * months) return fail("These payments don't add up to the amount borrowed. Is there a larger payment at the end?");
      if (quotedPayment !== null && expected !== null) {
        const gap = toCents(quotedPayment - expected);
        if (Math.abs(gap) > Math.max(2, expected * 0.005)) {
          warnings.push(
            gap > 0
              ? `At ${percent(stated!)} for ${months} months, the payment should be about ${money(expected)}. They quoted ${money(quotedPayment)}, which adds ${money(toCents(gap * months))} in total. Ask what the extra pays for.`
              : `At ${percent(stated!)} for ${months} months, the payment should be about ${money(expected)}, but they quoted ${money(quotedPayment)}. Ask if there's a larger payment at the end.`,
          );
        }
      }
      if (buying && months > 72) warnings.push(`Over ${months} months, you could owe more than it's worth for a long time.`);
      const payments = level(payment, months);
      const financed = toCents(cashPrice - dueToday);
      return finish({
        total: dueToday + payment * months,
        cashPrice,
        dueToday,
        financed,
        payments,
        periodsPerYear: 12,
        payment,
        paymentCount: months,
        // With no quoted payment or fee, the stated rate is the real one; solving again would only add rounding noise.
        yearlyRate: quotedPayment === null && financed === borrowed ? stated : yearlyRate(financed, payments, 12),
        months,
        ending: buying ? "own" : "repaid",
      });
    }

    case "lease": {
      const months = amount("months");
      const payment = amount("payment");
      const dueToday = amount("dueToday");
      const price = value("price");
      const last = offer.keep ? amount("buyout") : amount("endFee");
      const payments = [...level(payment, months - 1), { period: months, amount: last }];
      const financed = price === null ? null : toCents(price - dueToday);
      return finish({
        total: dueToday + payment * (months - 1) + last,
        cashPrice: offer.keep ? price : null,
        dueToday,
        financed,
        payments,
        periodsPerYear: 12,
        payment,
        paymentCount: months - 1,
        yearlyRate: offer.keep && financed !== null ? yearlyRate(financed, payments, 12) : null,
        months,
        ending: offer.keep ? "own" : "return",
      });
    }

    case "installments": {
      const count = amount("count");
      const payment = amount("payment");
      const dueToday = amount("dueToday");
      const price = value("price");
      const perYear = PERIODS_PER_YEAR[offer.every ?? "month"];
      const payments = level(payment, count);
      payments[count - 1]!.amount += amount("endFee");
      const total = dueToday + payment * count + amount("endFee");
      if (price !== null && total < price - 0.01 * (count + 1)) return fail("These payments add up to less than the price. Is a payment missing?");
      const financed = price === null ? null : toCents(price - dueToday);
      return finish({
        total,
        cashPrice: price,
        dueToday,
        financed,
        payments,
        periodsPerYear: perYear,
        payment,
        paymentCount: count,
        yearlyRate: financed === null ? null : yearlyRate(financed, payments, perYear),
        months: (count / perYear) * 12,
        ending: "own",
      });
    }

    case "payday": {
      const cash = amount("amount");
      const fee = amount("fee");
      const days = amount("days");
      if (cash === 0) return fail("Cash you get must be more than $0.");
      if (fee > 0) warnings.push(`If you can't repay in ${days} days, each extension could cost another ${money(fee)} without lowering what you owe.`);
      return finish({
        total: cash + fee,
        cashPrice: cash,
        dueToday: 0,
        financed: cash,
        payments: [{ period: 1, amount: cash + fee }],
        periodsPerYear: 365 / days,
        payment: cash + fee,
        paymentCount: 1,
        yearlyRate: (fee / cash) * (365 / days) * 100,
        months: (days / 365) * 12,
        ending: "repaid",
      });
    }
  }
}

/** Skip questions whose answer wouldn't change this offer. */
function needed(offer: Offer, field: Field): boolean {
  if (field.key === "endFee" && offer.kind === "lease") return !offer.keep;
  return true;
}
