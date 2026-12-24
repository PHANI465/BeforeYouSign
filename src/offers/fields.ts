export type Kind = "loan" | "cash-loan" | "lease" | "installments" | "payday";
export type Every = "week" | "two-weeks" | "month";

export interface Field {
  key: string;
  label: string;
  unit: "$" | "%" | "months" | "days" | "payments";
  max: number;
  required?: boolean;
  /** Shown under the box when the label isn't enough. */
  hint?: string;
  /** What to ask the seller or lender when this is left empty. */
  ask?: string;
}

export interface KindInfo {
  label: string;
  fields: Field[];
  /** Worth asking whatever the numbers say. */
  alwaysAsk: string[];
}

const months: Field = { key: "months", label: "Length", unit: "months", max: 480, required: true };
const quoted: Field = {
  key: "payment",
  label: "Monthly payment",
  unit: "$",
  max: 1e6,
  hint: "Enter this, the yearly rate, or both.",
};
const rate: Field = { key: "rate", label: "Yearly rate (APR)", unit: "%", max: 1000, ask: "What is the yearly rate (APR)?" };

export const KINDS: Record<Kind, KindInfo> = {
  loan: {
    label: "Loan to buy something",
    fields: [
      { key: "price", label: "Price", unit: "$", max: 1e7, required: true },
      { key: "discount", label: "Cash back or discount", unit: "$", max: 1e7 },
      {
        key: "taxAndFees",
        label: "Tax and fees",
        unit: "$",
        max: 1e6,
        ask: "What is the full price with tax and every fee included?",
      },
      { key: "dueToday", label: "Paid today", unit: "$", max: 1e7, hint: "Down payment plus any trade-in." },
      rate,
      months,
      quoted,
    ],
    alwaysAsk: ["Which add-ons are in this price, and can I say no to them?", "Is there a fee for paying the loan off early?"],
  },
  "cash-loan": {
    label: "Personal loan",
    fields: [
      { key: "amount", label: "Loan amount", unit: "$", max: 1e7, required: true },
      {
        key: "upfrontFee",
        label: "Fee taken out of the loan",
        unit: "$",
        max: 1e6,
        hint: "Often called an origination fee.",
        ask: "Is a fee taken out before I get the money?",
      },
      rate,
      months,
      quoted,
    ],
    alwaysAsk: ["Can the rate change later?", "Is there a fee for paying the loan off early?"],
  },
  lease: {
    label: "Lease",
    fields: [
      { key: "price", label: "Price of the item", unit: "$", max: 1e7, ask: "What price is this lease based on?" },
      { key: "dueToday", label: "Due at signing", unit: "$", max: 1e7, required: true, hint: "Counted as including your first payment." },
      { key: "payment", label: "Monthly payment", unit: "$", max: 1e6, required: true },
      months,
      { key: "endFee", label: "Fee when you return it", unit: "$", max: 1e6, ask: "What will I owe when I return it?" },
      { key: "buyout", label: "Price to buy it at the end", unit: "$", max: 1e7, ask: "What would it cost to buy it at the end?" },
    ],
    alwaysAsk: ["For a car: how many miles a year are included, and what does each extra mile cost?", "What counts as damage when I return it?"],
  },
  installments: {
    label: "Pay later or rent-to-own",
    fields: [
      { key: "price", label: "Price if you paid cash", unit: "$", max: 1e7, ask: "What would this cost if I paid cash today?" },
      { key: "dueToday", label: "Paid today", unit: "$", max: 1e7 },
      { key: "payment", label: "Each payment", unit: "$", max: 1e6, required: true },
      { key: "count", label: "Number of payments", unit: "payments", max: 1000, required: true, hint: "Not counting today's." },
      { key: "endFee", label: "Fee to own it at the end", unit: "$", max: 1e6 },
    ],
    alwaysAsk: ["What happens if a payment is late?", "If I pay it off early, does the total go down?"],
  },
  payday: {
    label: "Payday loan",
    fields: [
      { key: "amount", label: "Cash you get", unit: "$", max: 1e5, required: true },
      { key: "fee", label: "Fee", unit: "$", max: 1e5, required: true },
      { key: "days", label: "Due in", unit: "days", max: 365, required: true },
    ],
    alwaysAsk: ["If I can't repay it on time, what does an extension cost?", "Will you take the money from my bank account automatically?"],
  },
};

export const PERIODS_PER_YEAR: Record<Every, number> = { week: 52, "two-weeks": 26, month: 12 };
