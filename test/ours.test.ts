import { expect, test } from "vitest";
import { FileProblem, type OpenedFile } from "../src/files/open.ts";
import { markPage, type Reader, readWithOurs } from "../src/files/ours.ts";
import { sortLabels } from "../src/files/pieces.ts";

const names = ["nothing", "B-date", "I-date", "B-mileage", "I-mileage", "B-problems:brakes", "I-problems:brakes", "kind:listing", "kind:inspection"];

/** Stands in for the model: every word is a piece, and the words below are what it recognises. */
function pretend(knows: Record<string, string>, longest = 1000): Reader & { read: string[] } {
  const words: string[] = [];
  const read: string[] = [];
  return {
    read,
    labels: sortLabels(names),
    floor: 0.5,
    longest,
    cut(text) {
      const tokens = [null, ...(text.match(/\s*\S+|\s+$/g) ?? []), null];
      return { ids: tokens.map((token) => (token === null ? 0 : words.push(token))), tokens: tokens.map((token) => (token === null ? null : "x".repeat(new TextEncoder().encode(token).length))) };
    },
    async score(ids) {
      const page = ids.map((id) => (id === 0 ? "" : words[id - 1]!.trim()));
      read.push(page.join(" ").trim());
      return Float32Array.from(page.flatMap((word, at) => names.map((name) => (name === (at === 0 ? "kind:inspection" : (knows[word] ?? "nothing")) ? 10 : 0))));
    },
  };
}
const knows = { "2024-05-06": "B-date", "41,200": "B-mileage", miles: "I-mileage", Pads: "B-problems:brakes", worn: "I-problems:brakes" };
const file = (name: string, pages: string[], more: Partial<OpenedFile> = {}): OpenedFile => ({ name, type: "application/pdf", data: new Uint8Array(), pages, ...more });

test("our own reader turns a page into checked facts", async () => {
  const facts = await readWithOurs(pretend(knows), [file("check.pdf", ["Inspected 2024-05-06\n41,200 miles\nPads worn"])]);
  expect(facts.files).toEqual([{ file: 1, name: "check.pdf", kind: "inspection", problem: "" }]);
  expect(facts.mileage).toMatchObject([{ date: "2024-05-06", reading: 41200, page: 1, proof: "found" }]);
  expect(facts.problems).toMatchObject([{ part: "brakes", what: "Pads worn", urgent: false, proof: "found" }]);
});

test("a long page is read in parts, and the marks still point at the right words", async () => {
  const text = `${"Some café words here\n".repeat(20)}41,200 miles\n${"More words\n".repeat(20)}`;
  const reader = pretend(knows, 30);
  const { marks, kind } = await markPage(reader, text);
  expect(reader.read.length).toBeGreaterThan(3);
  expect(marks.map(({ label, start, end }) => [label, text.slice(start, end)])).toEqual([["mileage", "41,200 miles"]]);
  expect(kind).toBe("inspection");
});

test("pages that are pictures are named, not skipped in silence", async () => {
  const reader = pretend(knows);
  const facts = await readWithOurs(reader, [file("a.pdf", ["41,200 miles", "", " "]), file("b.pdf", ["Scanned by an app", "Pads worn"], { pictures: [true, false] }), file("c.jpg", [""])]);
  expect(facts.files.map(({ problem }) => problem)).toEqual([expect.stringMatching(/^Pages 2, 3 are pictures/), expect.stringMatching(/^Page 1 is a picture/), expect.stringMatching(/picture/)]);
  expect(reader.read).toEqual(["41,200 miles", "Pads worn"]);
  expect(facts.problems).toMatchObject([{ file: 2, page: 2 }]);
});

test("files that are all pictures are sent to another reader", async () => {
  await expect(readWithOurs(pretend(knows), [file("c.jpg", [""])])).rejects.toThrow(FileProblem);
});

test("it says how far along it is", async () => {
  const steps: string[] = [];
  await readWithOurs(pretend(knows), [file("a.pdf", ["one", "two"])], (done, of) => steps.push(`${done}/${of}`));
  expect(steps).toEqual(["1/2", "2/2"]);
});

test("a bad title the model passed over is still pointed out", async () => {
  const facts = await readWithOurs(pretend(knows), [file("ad.txt", ["41,200 miles", "Runs great\nHas a salvage title"])]);
  expect(facts.titles).toEqual([]);
  expect(facts.passedOver).toEqual([{ file: 1, page: 2, quote: "Has a salvage title", proof: "found" }]);
  expect(await readWithOurs(pretend(knows), [file("ad.txt", ["41,200 miles"])])).not.toHaveProperty("passedOver");
});
