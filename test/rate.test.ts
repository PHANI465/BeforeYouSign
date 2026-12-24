import { describe, expect, test } from "vitest";
import { levelPayment, yearlyRate } from "../src/offers/rate.ts";

const level = (amount: number, count: number) => Array.from({ length: count }, (_, i) => ({ period: i + 1, amount }));

describe("yearly rate, against the Federal Reserve's Annual Percentage Rate Tables, Volume I", () => {
  test("the worked example on page 1: $332.20 financed, $65.11 finance charge, 24 monthly payments", () => {
    // The tables step by a quarter point, and the example picks the nearest column: 17.75%.
    const rate = yearlyRate(332.2, level((332.2 + 65.11) / 24, 24), 12)!;
    expect(Math.round(rate * 4) / 4).toBe(17.75);
  });

  // [payments per year, number of payments, finance charge per $100 as printed, yearly rate]
  test.each([
    [12, 6, 3.83, 13],
    [12, 15, 8.88, 13],
    [12, 35, 15.7, 10],
    [12, 41, 18.95, 10.25],
    [12, 48, 26.4, 12],
    [12, 50, 23.29, 10.25],
    [12, 55, 26.41, 10.5],
    [52, 24, 8.38, 34],
    [52, 24, 8.88, 36],
    [52, 24, 9.33, 37.75],
  ])("%i a year, %i payments, $%f per $100 is %f%%", (perYear, count, charge, rate) => {
    expect(yearlyRate(100, level((100 + charge) / count, count), perYear)).toBeCloseTo(rate, 1);
  });
});

test("finds the rate a payment was made from", () => {
  for (const rate of [0.5, 4.9, 18, 95, 400]) {
    for (const months of [2, 12, 60, 360]) {
      const exact = (10_000 * (rate / 1200)) / (1 - (1 + rate / 1200) ** -months);
      expect(yearlyRate(10_000, level(exact, months), 12)).toBeCloseTo(rate, 6);
    }
  }
});

test("payments that only repay the money are 0%, even when rounded to the cent", () => {
  expect(levelPayment(25_000, 0, 60)).toBe(416.67);
  expect(yearlyRate(25_000, level(416.67, 60), 12)).toBe(0);
  expect(yearlyRate(100, level(33.33, 3), 12)).toBe(0);
});

test("gives no rate when the payments don't repay the money", () => {
  expect(yearlyRate(1000, level(50, 10), 12)).toBeNull();
  expect(yearlyRate(0, level(50, 10), 12)).toBeNull();
});
