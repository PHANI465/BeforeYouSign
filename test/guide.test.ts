import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { ANSWERS, ASKS, FIRST } from "../src/guide/start.ts";
import { VISIT, visitQuestions } from "../src/guide/visit.ts";
import { markWords, WORDS, type Word } from "../src/guide/words.ts";

const words = (text: string) => text.split(/\s+/).length;

describe("the questions on the start page", () => {
  const paths: string[][] = [];
  const walk = (id: string, before: string[]) => {
    const path = [...before, id];
    if (ANSWERS[id] || !ASKS[id] || before.includes(id)) paths.push(path);
    else for (const { to } of ASKS[id].options) walk(to, path);
  };
  walk(FIRST, []);

  test("every tap leads somewhere, and to an answer within three questions", () => {
    for (const path of paths) {
      expect(ANSWERS[path.at(-1)!], path.join(" > ")).toBeDefined();
      expect(path.length - 1, path.join(" > ")).toBeLessThanOrEqual(3);
    }
  });

  test("nothing is left that no tap can reach", () => {
    const reached = new Set(paths.flat());
    for (const id of [...Object.keys(ASKS), ...Object.keys(ANSWERS)]) expect(reached.has(id), id).toBe(true);
    // One name can't be both a question and an answer.
    for (const id of Object.keys(ASKS)) expect(ANSWERS[id]).toBeUndefined();
  });

  test("options are few and short, with a way out when nothing fits", () => {
    for (const [id, { options }] of Object.entries(ASKS)) {
      expect(options.length, id).toBeGreaterThanOrEqual(2);
      expect(options.length, id).toBeLessThanOrEqual(6);
      for (const { label, note } of options) {
        expect(words(label), label).toBeLessThanOrEqual(8);
        expect(words(note ?? ""), note).toBeLessThanOrEqual(13);
      }
    }
    for (const id of [FIRST, "found", "seeing", "paying", "bought"]) expect(ASKS[id]!.options.some(({ label }) => /not sure/.test(label)), id).toBe(true);
  });

  test("links go to pages and forms that exist", () => {
    const places = ["/car#name", "/car#vin", "/car#files", "/visit", "/offers#own", "/words", ...Object.keys(WORDS).map((id) => `/words#${id}`)];
    for (const { todo } of Object.values(ANSWERS)) for (const { link } of todo) if (link?.href.startsWith("/")) expect(places).toContain(link.href);
    const page = readFileSync(new URL("../app/car/CarCheck.tsx", import.meta.url), "utf8");
    for (const way of ["name", "vin", "files"]) expect(page).toMatch(new RegExp(`^  ${way}: \\{ label`, "m"));
  });

  test("pages about paying a seller warn about money that can't be returned", () => {
    for (const id of ["deposit", "before-pay"]) expect(JSON.stringify(ANSWERS[id])).toMatch(/gift cards.*wire money/);
    expect(ANSWERS["bought-car"]!.todo[0].text).toMatch(/flashing, it smells hot.*turn the engine off/);
    for (const id of ["papers", "before-pay"]) expect(JSON.stringify(ANSWERS[id])).toMatch(/bank's name .*[Aa]sk that bank/);
    expect(JSON.stringify(ANSWERS.ad)).toMatch(/sign of a scam. Don't send money/);
    expect(ANSWERS["bought-recall"]!.todo[0].text).toMatch(/stop driving/);
  });

  test("it never tells anyone to buy a car, or not to", () => {
    const said = JSON.stringify([ASKS, ANSWERS, VISIT, WORDS]);
    expect(said).not.toMatch(/\b(you should buy|buy (it|this|the) (car|one) now|don't buy|walk away|good deal|bad deal)\b/i);
  });
});

describe("car words", () => {
  test("marks each word once, and the longer name wins", () => {
    expect(markWords("Is the rebuilt title a title with a lien?")).toEqual(["Is the ", { id: "rebuilt-title", text: "rebuilt title" }, " a ", { id: "title", text: "title" }, " with a ", { id: "lien", text: "lien" }, "?"]);
    expect(markWords("The VIN, then the VIN again.")).toHaveLength(3);
  });

  test("leaves ordinary words alone", () => {
    for (const text of ["Take the car as it is today.", "She was entitled to it.", "The untitled file recalled nothing.", "Is it leaking?"]) expect(markWords(text)).toEqual([text]);
    expect(markWords("It's sold as is.")).toContainEqual({ id: "as-is", text: "as is" });
  });

  test("puts the sentence back together exactly", () => {
    for (const { todo } of Object.values(ANSWERS)) for (const { text } of todo) expect(markWords(text).map((part) => (typeof part === "string" ? part : part.text)).join("")).toBe(text);
  });

  test("meanings are short", () => {
    for (const { word, means, why } of Object.values(WORDS as Record<string, Word>)) for (const text of [means, why ?? ""]) expect(words(text), word).toBeLessThanOrEqual(36);
  });
});

describe("the checklist", () => {
  test("every check has its own name", () => {
    const ids = VISIT.flatMap(({ checks }) => checks.map(({ id }) => id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("sorts what was off by who to ask, with the worst first", () => {
    const result = visitQuestions({ vin: "off", paint: "off", brakes: "off", tires: "fine", rust: "unsure", miles: "unsure" });
    expect(result.stop).toEqual(["Why doesn't the VIN on the car match the papers?"]);
    expect(result.seller).toHaveLength(1);
    expect(result.mechanic).toEqual(["What's wrong with the brakes, and is it safe to drive?"]);
    expect(result.unsure).toEqual(["Look low down, around the wheels and under the doors."]);
    expect(result.again).toEqual(["Compare the miles on the dashboard with the papers and repair bills."]);
    expect(result.answered).toBe(6);
  });

  test("no answers means no questions, and it says so", () => {
    expect(visitQuestions({})).toMatchObject({ stop: [], seller: [], mechanic: [], again: [], unsure: [], answered: 0 });
  });
});
