import { expect, test } from "vitest";
import { chancesOf, joinPieces, parts, type Place, placesOf, sortLabels, sureCore } from "../src/files/pieces.ts";

const names = ["nothing", "B-vins", "I-vins", "B-mileage", "I-mileage", "B-accidents:minor", "I-accidents:minor", "B-accidents:severe", "I-accidents:severe", "B-claims:title", "I-claims:title", "kind:title"];
const labels = sortLabels(names);
/** A piece's chances: most of them go to the labels given, in the shares given. */
const chance = (shares: Record<string, number>) => Float32Array.from(names, (name) => shares[name] ?? 0);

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
  const best = ["kind:title", "nothing", "nothing", "B-vins", "I-vins", "I-vins", "B-mileage", "I-mileage", "I-mileage", "I-mileage"];
  expect(joinPieces(text, places, best.map((name) => chance({ [name]: 1 })), labels).map(({ label, start, end }) => [label, text.slice(start, end)])).toEqual([["vins", "ABC123"], ["mileage", "40,000 mi"]]);
});

const text = "one two three";
const places: Place[] = [[0, 0], [0, 3], [3, 7], [7, 13]];
const read = (pieces: Record<string, number>[]) => joinPieces(text, places, [chance({ nothing: 1 }), ...pieces.map(chance)], labels).map(({ label, start, end }) => `${label} ${text.slice(start, end)}`);

test("a fact is split where a new one begins, or where words between them weren't marked", () => {
  const [begin, inside, nothing] = [{ "B-claims:title": 1 }, { "I-claims:title": 1 }, { nothing: 1 }];
  expect(read([begin, inside, inside])).toEqual(["claims:title one two three"]);
  expect(read([begin, begin, inside])).toEqual(["claims:title one", "claims:title two three"]);
  expect(read([inside, nothing, inside])).toEqual(["claims:title one", "claims:title three"]);
});

test("the pieces of one accident decide its kind together, instead of making three accidents", () => {
  expect(read([{ "B-accidents:minor": 0.6, "B-accidents:severe": 0.4 }, { "I-accidents:minor": 0.1, "I-accidents:severe": 0.9 }, { "I-accidents:minor": 0.55, "I-accidents:severe": 0.45 }])).toEqual(["accidents:severe one two three"]);
});

test("a fact is as sure as its pieces are together", () => {
  const [mark] = joinPieces(text, places, [chance({ nothing: 1 }), chance({ "B-vins": 0.8, nothing: 0.2 }), chance({ "I-vins": 0.6, nothing: 0.4 }), chance({ nothing: 1 })], labels);
  expect(mark!.sure).toBeCloseTo(0.7);
});

test("a doubtful end doesn't hide the part of a fact that's certain", () => {
  const core = (label: string, sure: number[]) => sureCore({ label, start: 0, end: 13, pieces: sure.map((value, i) => ({ start: places[i + 1]![0], end: places[i + 1]![1], sure: value })) }, 0.9);
  expect(core("accidents:severe", [1, 0.99, 0.5])).toEqual({ label: "accidents:severe", start: 0, end: 7 });
  expect(core("accidents:severe", [0.3, 1, 1])).toEqual({ label: "accidents:severe", start: 3, end: 13 });
  // One sure piece isn't enough, and neither are two with a doubtful one between them.
  expect(core("accidents:severe", [1, 0.5, 0.5])).toBeNull();
  expect(core("accidents:severe", [1, 0.1, 1])).toBeNull();
  expect(core("vins", [1, 1, 0.5])).toBeNull();
});

test("scores become chances", () => {
  const chances = chancesOf(new Float32Array([1000, 1000, -1000]));
  expect([...chances]).toEqual([0.5, 0.5, 0]);
});
