import { existsSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { judge } from "../src/files/judge.ts";
import { ANSWERS, ASKS } from "../src/guide/start.ts";
import { AD_AND_PAPERS, EXAMPLE } from "../src/site/example.ts";
import { PAGES, REPORT } from "../src/site/links.ts";
import { DONE, NEXT } from "../src/site/progress.ts";
import { NOT_TESTED, TESTS } from "../src/site/proof.ts";
import { QUESTIONS } from "../src/site/questions.ts";

const file = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const flat = (text: string) => text.toLowerCase().replace(/\s+/g, " ");

describe("the example on the home page", () => {
  const { claims, files, ...records } = EXAMPLE.facts;
  const ad = flat(claims.map(({ quote }) => quote).join(" "));
  const papers = Object.values(records).flat().map(({ quote }) => flat(quote));

  test("uses the ad's own words", () => {
    for (const { ad: words } of AD_AND_PAPERS) expect(ad).toContain(flat(words.join("")));
  });
  test("uses the papers' own words and dates", () => {
    for (const { paper, when } of AD_AND_PAPERS) expect(papers.some((quote) => quote.includes(flat(paper)) && quote.startsWith(when ?? "")), paper).toBe(true);
  });
  test("still gets the answer it's shown with", () => {
    expect(judge(EXAMPLE.facts, null, "2026-12-24").label).toBe("Serious problems found");
  });
});

describe("links between pages", () => {
  const anchors = (path: string) => [...file(`app${path}/page.tsx`).matchAll(/<Part id="([^"]+)"/g)].map(([, id]) => id);
  const pages = [...PAGES.map(({ href }) => href), ""];

  test("every page in the menu exists", () => {
    for (const { href } of PAGES) expect(existsSync(new URL(`../app${href}/page.tsx`, import.meta.url)), href).toBe(true);
  });
  test("every link in the new pages goes to a page, and to a part that's on it", () => {
    const sources = ["app/page.tsx", "app/Blocks.tsx", "app/layout.tsx", "app/not-found.tsx", ...["about", "how-it-works", "questions"].map((name) => `app/${name}/page.tsx`)].map(file).join("\n");
    const links = [...sources.matchAll(/href="(\/[^"]*)"/g)].map(([, href]) => href!).concat(QUESTIONS.flatMap(({ link }) => (link?.href.startsWith("/") ? [link.href] : [])));
    expect(links.length).toBeGreaterThan(15);
    for (const link of links) {
      const [path, id] = link.replace(/^\/$/, "").split("#") as [string, string?];
      expect(pages, link).toContain(path);
      if (id && (path === "/about" || path === "/how-it-works")) expect(anchors(path), link).toContain(id);
      if (id && path === "/car") expect(["name", "vin", "files", "example"], link).toContain(id);
      if (id && path === "/offers") expect(id).toBe("own");
    }
  });
  test("the forms for reports exist, and tell people to leave private things out", () => {
    for (const url of Object.values(REPORT)) expect(file(`.github/ISSUE_TEMPLATE/${new URL(url).searchParams.get("template")}`)).toMatch(/leave out names, phone numbers, the VIN/);
  });
  test("no part of the home page takes a name that an old link to a question uses", () => {
    const ids = [...file("app/page.tsx").matchAll(/\bid="([^"]+)"/g)].map(([, id]) => id!).concat(QUESTIONS.map(({ id }) => id), "content", "site-menu");
    for (const id of [...Object.keys(ASKS), ...Object.keys(ANSWERS)]) expect(ids).not.toContain(id);
  });
});

describe("what the site says about itself", () => {
  const said = JSON.stringify([QUESTIONS, TESTS, NOT_TESTED, DONE, NEXT]) + ["app/page.tsx", "app/about/page.tsx", "app/how-it-works/page.tsx"].map(file).join("");
  test("never tells anyone to buy a car, or not to", () => {
    expect(said).not.toMatch(/\b(you should buy|buy (it|this|the) (car|one) now|don't buy|walk away|good deal|bad deal)\b/i);
  });
  test("gives the same test results as the README", () => {
    const readme = file("README.md");
    for (const number of ["453 (96%)", "| Found recalls, but missed one filed under another name | 12 |", "to check by VIN | 6 |", "471 real cars"]) expect(readme).toContain(number);
    expect(TESTS[0]!.on).toContain("471 real cars");
    expect(TESTS[0]!.result).toMatch(/453 .*12 .*6 /);
    expect(file("training/README.md")).toMatch(/Facts found \| 96\.2% \| 96\.2% \| 96\.2%[\s\S]*Papers without a mistake \| 71\.0%/);
  });
});
