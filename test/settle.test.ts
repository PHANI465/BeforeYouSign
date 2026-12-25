import { describe, expect, test } from "vitest";
import { differences, type ReaderId } from "../src/files/differ.ts";
import type { CheckedFacts } from "../src/files/facts.ts";
import { CHECKS } from "../src/files/settle.ts";

const empty: CheckedFacts = { files: [], vins: [], mileage: [], titles: [], accidents: [], repairs: [], problems: [], warranty: [], claims: [], price: [], owners: [] };
const read = (reader: ReaderId, facts: { [Key in keyof CheckedFacts]?: object[] }) => {
  const filled = Object.fromEntries(Object.entries(facts).map(([key, items]) => [key, items.map((item) => ({ file: 1, page: 1, proof: "found", date: "", state: "", ...item }))]));
  return { reader, facts: { ...empty, ...filled } as CheckedFacts };
};
const rulings = (...readings: ReturnType<typeof read>[]) => differences(readings).differences.map(({ ruling }) => ruling?.backs ?? "open");
const title = (kind: string, quote: string) => ({ titles: [{ kind, quote }] });

describe("which reader the file backs", () => {
  test("the one that found a bad title the file names", () => {
    expect(rulings(read("free", title("rebuilt", "Title brand: Prior Salvage")), read("ours", {}))).toEqual([["free"]]);
  });
  test("the one that left out what the file doesn't say", () => {
    expect(rulings(read("free", { warranty: [{ kind: "factory warranty", quote: "Store warranty for 6 months" }] }), read("ours", {}))).toEqual([["ours"]]);
    expect(rulings(read("free", {}), read("ours", { mileage: [{ reading: 937, unit: "miles", quote: "Aug 27, 2023 3,937 mi" }] }))).toEqual([["free"]]);
  });
  test("the one that's right about how bad a crash was", () => {
    const crash = (severity: string) => ({ accidents: [{ what: "Hit from behind", severity, quote: "Hit from behind, airbags deployed" }] });
    expect(rulings(read("free", crash("severe")), read("ours", crash("minor")))).toEqual([["free"]]);
  });
  test("the one that's right about what can't wait", () => {
    const worn = (urgent: boolean, words: string) => ({ problems: [{ part: "brakes", what: "Pads worn", urgent, quote: `Pads worn. ${words}` }] });
    expect(rulings(read("free", worn(false, "Repair today")), read("ours", worn(true, "Repair today")))).toEqual([["ours"]]);
    expect(rulings(read("free", worn(false, "Quote given")), read("ours", worn(true, "Quote given")))).toEqual(["open"]);
  });
  test("nobody, when the words say something else", () => {
    const owners = (count: number) => ({ owners: [{ count, quote: "Number of owners: 2" }] });
    expect(rulings(read("free", owners(3)), read("ours", owners(4)))).toEqual([[]]);
    expect(rulings(read("free", owners(3)), read("own", owners(2)), read("ours", owners(2)))).toEqual([["own", "ours"]]);
  });
  test("both of three readers that agree", () => {
    const owners = { owners: [{ count: 2, quote: "Number of owners: 2" }] };
    expect(rulings(read("free", owners), read("own", owners), read("ours", {}))).toEqual([["free", "own"]]);
  });
});

test("a count of owners that isn't the one in the file", () => {
  const says = (count: number, quote: string) => CHECKS.owners({ count, quote, file: 1, page: 1, proof: "found" })?.backs;
  expect([says(2, "Number of owners: 2"), says(3, "Number of owners: 2"), says(1, "Same owner since 2019"), says(2, "2 owners, 88,000 miles")]).toEqual([true, false, undefined, undefined]);
});

describe("what the simple rules leave to a person", () => {
  test("words in a photo, except a VIN, which can prove itself", () => {
    expect(rulings(read("free", { titles: [{ kind: "flood", quote: "Flood title", proof: "picture" }] }), read("own", {}))).toEqual(["open"]);
    expect(rulings(read("free", { vins: [{ vin: "1HGCR2F85DA000184", quote: "1HGCR2F85DA000184", proof: "picture" }] }), read("own", {}))).toEqual([["free"]]);
    expect(rulings(read("free", { vins: [{ vin: "1HGCR2F85DA000185", quote: "1HGCR2F85DA000185", proof: "picture" }] }), read("own", {}))).toEqual(["open"]);
  });
  test("lines that use a title's words for something else", () => {
    const says = (kind: "rebuilt" | "salvage", quote: string) => CHECKS.titles({ kind, quote, date: "", state: "", file: 1, page: 1, proof: "found" });
    for (const quote of ["Rebuilt engine in 2020, clean title", "Rebuilt the transmission at 120,000 miles", "Salvage, rebuilt and flood titles must be disclosed by law"]) expect(says("rebuilt", quote), quote).toBeNull();
    for (const quote of ["Parts from salvage yard used", "Total loss of coolant found", "Salvage: none reported"]) expect(says("salvage", quote), quote).toBeNull();
  });
  test("miles that aren't what the car has driven, and prices of something else", () => {
    const source = { file: 1, page: 1, proof: "found" as const };
    expect(CHECKS.mileage({ reading: 5000, unit: "miles", date: "", quote: "Next oil change due in 5,000 miles", ...source })).toBeNull();
    expect(CHECKS.price({ dollars: 95, quote: "Oil changes from $39.95", ...source })?.backs).toBe(false);
    expect(CHECKS.price({ dollars: 40, quote: "Oil changes $40", ...source })).toBeNull();
  });
});

test("a VIN that can't be real is still what the file says", () => {
  const check = CHECKS.vins({ vin: "1HGCR2F85DA000185", quote: "VIN 1HGCR2F85DA000185", file: 1, page: 1, proof: "found" });
  expect(check).toMatchObject({ backs: true, why: expect.stringContaining("can't be a real one") });
});
