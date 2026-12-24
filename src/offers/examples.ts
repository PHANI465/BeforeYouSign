import type { Offer } from "./cost.ts";

export const EXAMPLES: { label: string; offers: Offer[] }[] = [
  {
    label: "0% or $4,000 off a car",
    offers: [
      { name: "0% dealer loan", kind: "loan", values: { price: 25000, taxAndFees: 0, dueToday: 0, rate: 0, months: 60 } },
      { name: "$4,000 off, bank loan", kind: "loan", values: { price: 25000, discount: 4000, taxAndFees: 0, dueToday: 0, rate: 6.5, months: 60 } },
    ],
  },
  {
    label: "A $900 laptop, three ways",
    offers: [
      { name: "Rent-to-own", kind: "installments", every: "month", values: { price: 900, dueToday: 0, payment: 90, count: 18, endFee: 0 } },
      { name: "Pay in 4", kind: "installments", every: "two-weeks", values: { price: 900, dueToday: 225, payment: 225, count: 3, endFee: 0 } },
      { name: "Store loan", kind: "loan", values: { price: 900, taxAndFees: 0, dueToday: 0, rate: 29.99, months: 12 } },
    ],
  },
  {
    label: "Borrowing $500 until payday",
    offers: [
      { name: "Payday loan", kind: "payday", values: { amount: 500, fee: 75, days: 14 } },
      { name: "Credit union loan", kind: "cash-loan", values: { amount: 500, upfrontFee: 0, rate: 18, months: 6 } },
    ],
  },
  {
    label: "Lease or buy",
    offers: [
      {
        name: "Lease, then buy it",
        kind: "lease",
        keep: true,
        values: { price: 32000, dueToday: 3000, payment: 389, months: 36, endFee: 395, buyout: 19200 },
      },
      { name: "Buy with a loan", kind: "loan", values: { price: 32000, taxAndFees: 0, dueToday: 3000, rate: 6.9, months: 60 } },
    ],
  },
];
