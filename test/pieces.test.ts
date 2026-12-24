import { expect, test } from "vitest";
import { joinPieces, parts, type Place, placesOf } from "../src/files/pieces.ts";

test("word pieces are found in the text, even when a letter takes several bytes", () => {
  // "é" is two bytes and "🚗" is four, and the tokenizer writes each byte as one letter.
  expect(placesOf("Café 🚗 ok", [null, "Caf", "Ã©", "Ġ", "ðŁ", "ļ", "Ĺ", "Ġok", null])).toEqual([
    [0, 0], [0, 3], [3, 4], [4, 5], [5, 7], [5, 7], [5, 7], [7, 10], [0, 0],
  ]);
  expect(() => placesOf("one two", [null, "one", null])).toThrow("add up");
});

test("a page that's too long is split at the ends of lines, and nothing is lost", () => {
  const page = Array.from({ length: 50 }, (_, i) => `Line ${i} of the report`).join("\n");
  const split = parts(page, 200, (text) => text.length);
  expect(split.join("")).toBe(page);
  expect(split.every((part) => part.length <= 200)).toBe(true);
  expect(split.slice(0, -1).every((part) => part.endsWith("\n"))).toBe(true);
  expect(parts("x".repeat(1000), 300, (text) => text.length).join("")).toHaveLength(1000);
});

test("labelled pieces become marks, without the spaces and punctuation around them", () => {
  const text = "VIN: ABC123, 40,000 mi.";
  const places: Place[] = [[0, 0], [0, 3], [3, 4], [4, 8], [8, 11], [11, 12], [12, 15], [15, 19], [19, 22], [22, 23]];
  const labels = ["kind:title", "nothing", "nothing", "B-vins", "I-vins", "I-vins", "B-mileage", "I-mileage", "I-mileage", "I-mileage"];
  expect(joinPieces(text, places, labels).map(({ label, start, end }) => [label, text.slice(start, end)])).toEqual([["vins", "ABC123"], ["mileage", "40,000 mi"]]);
});

test("a fact is split where a new one begins, or where words between them weren't marked", () => {
  const text = "one two three";
  const places: Place[] = [[0, 0], [0, 3], [3, 7], [7, 13]];
  const read = (...labels: string[]) => joinPieces(text, places, ["nothing", ...labels]).map(({ start, end }) => text.slice(start, end));
  expect(read("B-claims:title", "I-claims:title", "I-claims:title")).toEqual(["one two three"]);
  expect(read("B-claims:title", "B-claims:title", "I-claims:title")).toEqual(["one", "two three"]);
  expect(read("I-claims:title", "nothing", "I-claims:title")).toEqual(["one", "three"]);
});
