import { expect, test } from "vitest";
import { compareOffers } from "../src/offers/compare.ts";
import { EXAMPLES } from "../src/offers/examples.ts";
import { readNumber, toDraft, toOffer, priceFrom } from "../src/offers/form.ts";

test.each([
  ["", null],
  ["  ", null],
  ["$", null],
  ["25000", 25000],
  ["$25,000.50", 25000.5],
  ["6.9%", 6.9],
  [".5", 0.5],
  ["60 months", 60],
])("reads %j as %j", (text, value) => expect(readNumber(text)).toBe(value));

test.each(["abc", "-5", "1,00", "1.2.3", "5e3", "."])("points out %j instead of guessing", (text) => expect(readNumber(text)).toBeNaN());

test("examples survive being shown in the form", () => {
  for (const { offers } of EXAMPLES) expect(compareOffers(offers.map(toDraft).map(toOffer))).toEqual(compareOffers(offers));
});

test.each<[string, string | null]>([
  ["#price=9800", "9,800"],
  ["#price=9800.5", "9,800.5"],
  ["", null],
  ["#price=", null],
  ["#price=0", null],
  ["#price=99999999", null],
  ["#price=<b>1</b>", null],
])("a price passed from the car page: %s", (hash, price) => expect(priceFrom(hash)).toBe(price));
