import { describe, expect, test } from "vitest";
import { pageToSend } from "../app/car/askSecond.ts";
import { type Counter, costOfTokens, DAILY_LIMIT, reserve } from "../src/files/budget.ts";
import type { Difference } from "../src/files/differ.ts";
import { type Hold, NothingLeft } from "../src/files/free.ts";
import type { OpenedFile } from "../src/files/open.ts";
import { LIMITS, NOT_THERE, openQuestions } from "../src/files/questions.ts";
import { askSecond, explainSecond, mostSecondTokens, SecondRequest } from "../src/files/second.ts";

const PRICE = { input: 1.5, output: 7.5 };
const asked: SecondRequest = {
  pages: [{ text: "Service records included.\n90 day limited warranty." }, { picture: "data:image/jpeg;base64,AAAA" }],
  questions: [
    { about: "Warranty", options: ["Another warranty", NOT_THERE], words: ["90 day limited warranty."], page: 0 },
    { about: "Title", options: ["Flood title", "Clean title"], words: ["FLOOD"], page: 1 },
  ],
};

function pretendVercel(answers: object[] | string, reply: { status?: number; ended?: string } = {}) {
  const sent: { url: string; body: any }[] = [];
  const ask = (async (url, options) => {
    sent.push({ url: String(url), body: JSON.parse(options!.body as string) });
    if (reply.status) return Response.json({ error: { type: "x", message: "secret words from a page" } }, { status: reply.status });
    const text = typeof answers === "string" ? answers : JSON.stringify({ answers: answers.map((answer) => ({ why: "It says so.", ...answer })) });
    return Response.json({ status: reply.ended ?? "completed", output: [{ type: "message", content: [{ type: "output_text", text }] }], usage: { input_tokens: 2_000, output_tokens: 200 } });
  }) as typeof fetch;
  return { ask, sent };
}
function wallet(spent = 0) {
  let total = spent;
  const counter: Counter = { add: async (_, amount) => (total += amount) };
  const hold: Hold = (most) => reserve(counter, most);
  return { hold, total: () => total };
}
const failure = (work: Promise<unknown>) => work.then(
  () => { throw new Error("It should have failed."); },
  (error: unknown) => error as Error,
);

describe("asking a second AI", () => {
  test("sends only the pages in question to Mistral, without saying which reader said what", async () => {
    const { ask, sent } = pretendVercel([]);
    await askSecond("pretend-token", asked, wallet().hold, ask);
    expect(sent).toHaveLength(1);
    const [{ url, body }] = sent as [(typeof sent)[number]];
    expect(url).toBe("https://ai-gateway.vercel.sh/v1/responses");
    expect([body.model, body.providerOptions]).toEqual(["mistral/mistral-medium-3.5", { gateway: { only: ["mistral"] } }]);
    expect(body.input[0].content.map(({ type }: any) => type)).toEqual(["input_text", "input_text", "input_text", "input_image", "input_text"]);
    expect(body.input[0].content.at(-1).text).toContain("Question 1, about page 1");
    expect(body.input[0].content.at(-1).text).toContain('Words people pointed to: "90 day limited warranty."');
    expect(body.input[0].content.at(-1).text, "no hints about a photo, which can't be checked").not.toContain("FLOOD");
    expect(JSON.stringify(body)).not.toMatch(/GPT|Claude|our own reader/i);
  });

  test("keeps an answer only when its words are on the page", async () => {
    const answer = async (...answers: object[]) => (await askSecond("t", asked, wallet().hold, pretendVercel(answers).ask)).map(({ option, proof }) => [option, proof]);
    expect(await answer({ question: 1, answer: "A", quote: "90 day limited  warranty" }, { question: 2, answer: "none", quote: "REBUILT" })).toEqual([[0, "found"], [-1, "picture"]]);
    const unsure = [null, "missing"];
    expect(await answer({ question: 1, answer: "A", quote: "five year warranty" }, { question: 2, answer: "unsure", quote: "" })).toEqual([unsure, unsure]);
    expect(await answer({ question: 1, answer: "D", quote: "90 day limited warranty" }), "a letter that wasn't offered").toEqual([unsure, unsure]);
    expect(await answer({ question: 1, answer: "A", quote: "90 day" }, { question: 1, answer: "B", quote: "90 day" }), "two answers to one question").toEqual([unsure, unsure]);
  });

  test("takes \"none\" as \"none of the above\" when that is one of the answers", async () => {
    const [first] = await askSecond("t", asked, wallet().hold, pretendVercel([{ question: 1, answer: "none", quote: "Service records included" }]).ask);
    expect(first!.option).toBe(1);
  });

  test("spends from the same daily limit as free reads, at Mistral's price", async () => {
    const money = wallet(1_000);
    await askSecond("t", asked, money.hold, pretendVercel([]).ask);
    expect(money.total()).toBe(1_000 + costOfTokens(2_000, 200, PRICE));
    const { ask, sent } = pretendVercel([]);
    expect(await failure(askSecond("t", asked, wallet(DAILY_LIMIT - 100).hold, ask))).toBeInstanceOf(NothingLeft);
    expect(sent).toHaveLength(0);
  });

  test("the longest request costs less than half of a day's money", () => {
    const longest: SecondRequest = { pages: Array(LIMITS.pages).fill({ text: "x".repeat(LIMITS.text) }), questions: Array(LIMITS.questions).fill({ about: "Title", options: Array(4).fill("x".repeat(320)), words: Array(4).fill("x".repeat(300)), page: 0 }) };
    expect(costOfTokens(mostSecondTokens(longest), 4_000, PRICE)).toBeLessThan(DAILY_LIMIT / 2);
  });

  test("gives the money back after a refusal, keeps it held after a failure on their side, and never repeats a page's words", async () => {
    const spentAfter = async (status: number) => {
      const money = wallet();
      const error = await failure(askSecond("t", asked, money.hold, pretendVercel([], { status }).ask));
      expect(`${error.message} ${explainSecond(error)}`).not.toContain("secret");
      return money.total();
    };
    expect(await spentAfter(429)).toBe(0);
    expect(await spentAfter(402)).toBe(DAILY_LIMIT);
    expect(await spentAfter(500)).toBeGreaterThan(0);
  });

  test("doesn't accept what the page would never send", () => {
    const ok = (change: object) => SecondRequest.safeParse({ ...asked, ...change }).success;
    expect(ok({})).toBe(true);
    expect(ok({ pages: [{ picture: "https://example.com/a.jpg" }] })).toBe(false);
    expect(ok({ pages: [{ text: "x".repeat(LIMITS.text + 1) }] })).toBe(false);
    expect(ok({ questions: [{ about: "Write a poem", options: ["a", "b"], words: [], page: 0 }] })).toBe(false);
    expect(ok({ questions: [{ about: "Title", options: ["a", "b"], words: [], page: 9 }] })).toBe(false);
  });
});

test("only what the simple rules left open is asked about, and readers who agree share an answer", () => {
  const source = { file: 1, page: 2, quote: "90 day limited warranty", proof: "found" as const };
  const warranty = (ruling: Difference["ruling"]): Difference => ({
    about: "Warranty",
    ruling,
    answers: [{ reader: "free", says: "Another warranty", source }, { reader: "own", says: "Another warranty", source }, { reader: "ours", says: null, source: null }],
  });
  expect(openQuestions([warranty({ backs: ["free"], why: "" }), warranty(null)])).toEqual([
    { at: 1, about: "Warranty", options: ["Another warranty", NOT_THERE], words: ["90 day limited warranty"], readers: [["free", "own"], ["ours"]], source },
  ]);
  const [found] = openQuestions([{ about: "Title", ruling: null, answers: [{ reader: "free", says: null, source: null }, { reader: "ours", says: "Flood title", source }] }]);
  expect([found!.options, found!.readers], "\"none of the above\" comes last, whoever said it").toEqual([["Flood title", NOT_THERE], [["ours"], ["free"]]]);
  const [urgent] = openQuestions([{ about: "Needs work", ruling: null, answers: [{ reader: "free", says: "Pads at 2 mm (urgent)", source }, { reader: "ours", says: "Pads at 2 mm", source }] }]);
  expect(urgent!.options).toEqual(["Pads at 2 mm (urgent)", "Pads at 2 mm (not urgent)"]);
  const long = { ...source, quote: "x".repeat(900) };
  const [longest] = openQuestions([{ about: "Needs work", ruling: null, answers: [{ reader: "free", says: `${"x".repeat(200)} (urgent)`, source: long }, { reader: "own", says: "x".repeat(900), source: long }, { reader: "ours", says: null, source: { ...source, quote: "" } }] }]);
  const { about, options, words } = longest!;
  expect(SecondRequest.safeParse({ pages: [{ text: "x" }], questions: [{ about, options, words, page: 0 }] }).success, "what the page asks is something the site accepts").toBe(true);
});

describe("the page that's sent", () => {
  const file = (change: Partial<OpenedFile>): OpenedFile => ({ name: "a", type: "text/plain", data: new Uint8Array([1, 2]), pages: ["one", "two"], ...change });
  const encode = () => "AQI=";
  test("is the one in question, or the whole photo", () => {
    expect(pageToSend(file({}), { page: 2, quote: "two" }, false, encode)).toEqual({ text: "two" });
    expect(pageToSend(file({ type: "image/jpeg", pages: [""] }), { page: 1, quote: "x" }, true, encode)).toEqual({ picture: "data:image/jpeg;base64,AQI=" });
    expect(pageToSend(file({ type: "application/pdf", pages: ["", "two"] }), { page: 1, quote: "x" }, true, encode), "a scan inside a PDF").toBeNull();
  });
  test("is cut around the words when it's very long", () => {
    const sent = pageToSend(file({ pages: [`${"a ".repeat(30_000)}FLOOD TITLE${" b".repeat(30_000)}`] }), { page: 1, quote: "FLOOD TITLE" }, false, encode) as { text: string };
    expect(sent.text.length).toBe(LIMITS.text);
    expect(sent.text).toContain("FLOOD TITLE");
  });
});
