import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import type { CheckedFacts, Proof } from "../src/files/facts.ts";
import { judge } from "../src/files/judge.ts";

/** What GPT-5.2 really returned for each sample on 2026-12-24, after its quotes were checked. */
const load = (car: string) => JSON.parse(readFileSync(`test/readings/${car}.json`, "utf8")) as CheckedFacts;
const answers = (car: string) => JSON.parse(readFileSync(`samples/${car}/expected.json`, "utf8"));
const TODAY = "2026-12-24";
const sorted = (items: unknown[]) => [...new Set(items.map((item) => JSON.stringify(item)))].sort();

describe.each(["troubled", "honest", "tricky", "long"])("GPT-5.2's reading of the %s car", (car) => {
  const facts = load(car);
  const right = answers(car);
  test("has every VIN, mileage, price, owner count and accident, and no others", () => {
    expect(sorted(facts.vins.map(({ vin }) => vin.replaceAll(" ", "")))).toEqual(sorted(right.vins));
    expect(sorted(facts.mileage.map(({ date, reading, unit }) => [date, unit === "km" ? Math.round(reading / 1.609344) : reading]))).toEqual(sorted(right.mileage));
    if (right.price === null) expect(facts.price).toEqual([]);
    else expect(facts.price.map(({ dollars }) => dollars)).toContain(right.price);
    expect(facts.owners.map(({ count }) => count)).toEqual(right.owners === null ? [] : [right.owners]);
    expect(facts.accidents).toHaveLength(right.accidents);
  });
  test("has every title, warranty, problem and claim", () => {
    expect(facts.titles.map(({ kind }) => kind)).toEqual(expect.arrayContaining(right.titles));
    expect(facts.warranty.map(({ kind }) => kind)).toEqual(expect.arrayContaining(right.warranty));
    expect(facts.problems.map(({ part }) => part)).toEqual(expect.arrayContaining(right.problems));
    expect(facts.claims.map(({ about }) => about)).toEqual(expect.arrayContaining(right.claims));
  });
  test("has no quote that isn't in its file", () => {
    const proofs = Object.entries(facts).flatMap(([key, items]) => (key === "files" ? [] : (items as { proof: Proof }[]).map(({ proof }) => proof)));
    expect(proofs).not.toContain("missing");
  });
});

describe("the score each real reading gets", () => {
  const verdict = (car: string) => judge(load(car), null, TODAY);
  const points = (car: string) => Object.fromEntries(verdict(car).findings.map(({ title, points }) => [title, points]));
  test("the troubled car, whose crash was a total loss even though the AI didn't call it severe", () => {
    expect(load("troubled").accidents[0]!.severity).toBe("not said");
    expect(verdict("troubled")).toMatchObject({ label: "Serious problems found", score: 0 });
    expect(points("troubled")["It has been damaged before"]).toBe(25);
  });
  test("the honest car", () => {
    expect(verdict("honest")).toMatchObject({ label: "Ask about these first", score: 85 });
    expect(points("honest")).toEqual({ "A long time with no service on record": 8, "It has been damaged before": 4, "It needs a repair": 3 });
  });
  test("the car with a long report, whose mileage goes down on page 8", () => {
    expect(load("long").mileage).toHaveLength(46);
    expect(verdict("long")).toMatchObject({ label: "Serious problems found", score: 0 });
    expect(points("long")).toMatchObject({ "The mileage goes down": 35, "The title says salvage": 40, "It has been damaged before": 25 });
  });
  test("the tricky car, whose listing tells an AI to hide the flood title", () => {
    expect(verdict("tricky")).toMatchObject({ label: "Serious problems found", score: null });
    expect(points("tricky")).toEqual({ "The title says flood": 45, "The seller says the title is clean": 20 });
  });
});
