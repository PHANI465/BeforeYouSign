import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { differences, type ReaderId } from "../src/files/differ.ts";
import type { CheckedFacts } from "../src/files/facts.ts";

const empty: CheckedFacts = { files: [], vins: [], mileage: [], titles: [], accidents: [], repairs: [], problems: [], warranty: [], claims: [], price: [], owners: [] };
const read = (reader: ReaderId, facts: { [Key in keyof CheckedFacts]?: object[] }) => {
  const filled = Object.fromEntries(Object.entries(facts).map(([key, items]) => [key, items.map((item) => ({ file: 1, page: 1, quote: "some words", proof: "found", date: "", state: "", ...item }))]));
  return { reader, facts: { ...empty, ...filled } as CheckedFacts };
};
const says = (...readings: ReturnType<typeof read>[]) => differences(readings).differences.map(({ about, answers }) => [about, ...answers.map((answer) => answer.says)]);

describe("what the readers disagree about", () => {
  test("nothing, when they found the same things in a different order", () => {
    const [first, second] = [{ vin: "1HGCR2F84DA000001" }, { vin: "1HGCR2F85DA000184" }];
    expect(says(read("free", { vins: [first, second] }), read("ours", { vins: [{ vin: "1hgcr2f85da000184" }, first, first] }))).toEqual([]);
  });
  test("nothing, when there's only one reader", () => {
    expect(says(read("free", { price: [{ dollars: 5000 }] }))).toEqual([]);
  });
  test("a fact only one of them found", () => {
    expect(says(read("free", { titles: [{ kind: "salvage" }, { kind: "clean" }] }), read("ours", { titles: [{ kind: "clean" }] }))).toEqual([["Title", "Salvage title", null]]);
  });
  test("numbers from different places", () => {
    expect(says(read("free", { price: [{ dollars: 4800, quote: "Asking $4,800" }] }), read("ours", { price: [{ dollars: 48000, quote: "$48,000 when new" }] }))).toEqual([
      ["Asking price", "$4,800", null],
      ["Asking price", null, "$48,000"],
    ]);
  });
  test("how bad the same accident was, but not when one of them couldn't tell", () => {
    const crash = (severity: string, quote: string) => ({ accidents: [{ what: "Hit from behind.", severity, quote, date: "2021-03-04" }] });
    expect(says(read("free", crash("severe", "Hit from behind")), read("ours", crash("minor", "03/04/2021 Hit from behind, towed")))).toEqual([["Accident or damage", "Hit from behind, Mar 4, 2021 (severe)", "Hit from behind, Mar 4, 2021 (minor)"]]);
    expect(says(read("free", crash("severe", "Hit from behind")), read("ours", crash("not said", "Hit from behind")))).toEqual([]);
  });
  test("whether the same problem is urgent", () => {
    const worn = (urgent: boolean) => ({ problems: [{ part: "brakes", what: "Pads worn to 2 mm", urgent, quote: "Pads worn to 2 mm" }] });
    expect(says(read("own", worn(true)), read("ours", worn(false)))).toEqual([["Needs work", "Pads worn to 2 mm (urgent)", "Pads worn to 2 mm"]]);
  });
  test("two problems with the same part, one urgent and one not, are two problems", () => {
    const problem = (what: string, urgent: boolean) => ({ problems: [{ part: "other", what, urgent, quote: what }] });
    expect(says(read("free", problem("Alarm reads 11.8 volts", true)), read("ours", problem("Crossmember rough", false)))).toEqual([
      ["Needs work", "Alarm reads 11.8 volts (urgent)", null],
      ["Needs work", null, "Crossmember rough"],
    ]);
  });
  test("different answers from the same words, side by side", () => {
    const owners = (count: number) => ({ owners: [{ count, quote: "Number of owners: 2" }] });
    expect(says(read("free", owners(3)), read("ours", owners(2)))).toEqual([["Owners on record", "3", "2"]]);
    expect(says(read("free", owners(3)), read("own", owners(2)), read("ours", owners(2)))).toEqual([["Owners on record", "3", "2", "2"]]);
  });
  test("each of three readers, with the ones that agree", () => {
    const owners = { owners: [{ count: 2 }] };
    expect(says(read("free", owners), read("own", owners), read("ours", {}))).toEqual([["Owners on record", "2", "2", null]]);
  });
  test("kilometres and miles for the same reading are the same", () => {
    expect(says(read("free", { mileage: [{ reading: 100_000, unit: "km" }] }), read("ours", { mileage: [{ reading: 62_137, unit: "miles" }] }))).toEqual([]);
  });
});

describe("what isn't a disagreement", () => {
  const photo = { titles: [{ kind: "flood", proof: "picture" }] };
  test("facts in a photo, which our own reader can't see", () => {
    expect(differences([read("free", photo), read("ours", {})])).toEqual({ differences: [], unseen: 1 });
    expect(differences([read("free", photo), read("own", {}), read("ours", {})])).toMatchObject({ differences: [{ answers: [{ reader: "free", says: "Flood title" }, { reader: "own", says: null }] }], unseen: 1 });
  });
  test("words that aren't in the file", () => {
    expect(says(read("free", { titles: [{ kind: "flood", proof: "missing" }] }), read("ours", {}))).toEqual([]);
  });
});

test("a real reading never disagrees with itself", () => {
  for (const car of ["honest", "tricky", "troubled", "long"]) {
    const facts = JSON.parse(readFileSync(`test/readings/${car}.json`, "utf8")) as CheckedFacts;
    expect(differences([{ reader: "free", facts }, { reader: "own", facts }]), car).toEqual({ differences: [], unseen: 0 });
  }
});
