import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, test } from "vitest";
import { type Counter, costOfTokens, DAILY_LIMIT, freeReading, reserve } from "../src/files/budget.ts";
import type { Facts } from "../src/files/facts.ts";
import { explainFree, type Hold, LEAST_HOLD, mostTokens, NothingLeft, readFree } from "../src/files/free.ts";
import { type OpenedFile, openFiles } from "../src/files/open.ts";

const sample = (path: string) => ({ name: path.split("/").at(-1)!, data: new Uint8Array(readFileSync(`samples/${path}`)) });
const VIN = "1HGCR2F84DA000001";
const nothing: Facts = { files: [], vins: [], mileage: [], titles: [], accidents: [], repairs: [], problems: [], warranty: [], claims: [], price: [], owners: [] };

/** Vercel's AI Gateway, answering as OpenAI's Responses API does. */
function pretendVercel(reply: { facts?: Facts; text?: string; refusal?: boolean; status?: number; error?: object; ended?: object; input?: number; output?: number } = {}) {
  const sent: { url: string; token: string | null; body: any }[] = [];
  const ask = (async (url, options) => {
    sent.push({ url: String(url), token: new Headers(options!.headers).get("authorization"), body: JSON.parse(options!.body as string) });
    if (reply.status) return Response.json({ error: reply.error ?? { type: "x", message: "secret words from a file" } }, { status: reply.status });
    const said = reply.refusal ? { type: "refusal", refusal: "No." } : { type: "output_text", text: reply.text ?? JSON.stringify(reply.facts ?? nothing) };
    return Response.json({
      status: "completed",
      incomplete_details: null,
      output: [{ type: "reasoning", summary: [] }, { type: "message", role: "assistant", content: [said] }],
      usage: { input_tokens: reply.input ?? 20_000, output_tokens: reply.output ?? 3_000 },
      ...reply.ended,
    });
  }) as typeof fetch;
  return { ask, sent };
}
function wallet(spent = 0) {
  let total = spent;
  const counter: Counter = { add: async (_, amount) => (total += amount) };
  const hold: Hold = (most) => reserve(counter, most);
  return { counter, hold, total: () => total };
}
const failure = (read: Promise<unknown>) => read.then(
  () => { throw new Error("It should have failed."); },
  (error: unknown) => error as Error,
);

describe("free reading", () => {
  let files: OpenedFile[];
  beforeAll(async () => {
    files = await openFiles([sample("troubled/listing.txt"), sample("troubled/sale-terms.pdf"), sample("troubled/title-photo.jpg")]);
  });

  test("sends every file to OpenAI's GPT-5.2 through Vercel, and returns checked facts", async () => {
    const { ask, sent } = pretendVercel({ facts: { ...nothing, vins: [{ vin: VIN, file: 1, page: 1, quote: `VIN ${VIN}` }], price: [{ dollars: 9800, file: 1, page: 1, quote: "First $9,900 takes it." }] } });
    const facts = await readFree("pretend-token", files, wallet().hold, ask);
    expect(facts.vins[0]!.proof).toBe("found");
    expect(facts.price[0]!.proof).toBe("missing");

    expect(sent).toHaveLength(1);
    const [{ url, token, body }] = sent as [(typeof sent)[number]];
    expect([url, token]).toEqual(["https://ai-gateway.vercel.sh/v1/responses", "Bearer pretend-token"]);
    expect([body.model, body.providerOptions]).toEqual(["openai/gpt-5.2", { gateway: { only: ["openai"] } }]);
    const content = body.input[0].content;
    expect(content.map(({ type }: any) => type)).toEqual(["input_text", "input_text", "input_text", "input_file", "input_text", "input_image", "input_text"]);
    expect(content[1].text).toContain(files[0]!.pages[0]);
    expect(content[3].file_data).toBe(`data:application/pdf;base64,${readFileSync("samples/troubled/sale-terms.pdf").toString("base64")}`);
    expect(content[5].image_url).toMatch(/^data:image\/jpeg;base64,/);
    // File names come from the person's computer and aren't needed.
    expect(JSON.stringify(body)).not.toMatch(/listing\.txt|sale-terms|title-photo/);
  });

  test("asks in the way OpenAI's strict answers need", async () => {
    const { ask, sent } = pretendVercel();
    await readFree("t", files, wallet().hold, ask);
    const { format } = sent[0]!.body.text;
    expect(format.strict).toBe(true);
    const check = (part: any): void => {
      expect(part.type, JSON.stringify(part)).toBeTypeOf("string");
      expect(part).not.toHaveProperty("minimum");
      if (part.type === "array") check(part.items);
      if (part.type !== "object") return;
      expect(part.additionalProperties).toBe(false);
      expect(part.required).toEqual(Object.keys(part.properties));
      Object.values(part.properties).forEach(check);
    };
    check(format.schema);
  });

  test("counts what it really cost", async () => {
    const money = wallet();
    await readFree("t", files, money.hold, pretendVercel().ask);
    expect(money.total()).toBe(costOfTokens(20_000, 3_000));
  });

  test("sends nothing when the day's money can't cover the worst case", async () => {
    const money = wallet(DAILY_LIMIT - LEAST_HOLD);
    const { ask, sent } = pretendVercel();
    const error = await failure(readFree("t", files, money.hold, ask));
    expect(error).toBeInstanceOf(NothingLeft);
    expect(explainFree(error)).toMatch(/isn't enough free reading left today/);
    expect(sent).toEqual([]);
    expect(money.total()).toBe(DAILY_LIMIT - LEAST_HOLD);
  });

  const pages = (count: number, letters: number): OpenedFile => ({ name: "a.pdf", type: "application/pdf", data: new Uint8Array(1), pages: Array(count).fill("x".repeat(letters)) });
  test.each([
    ["scans", 0],
    ["pages full of text", 6_800],
  ])("30 %s fit in one read, and in one day's money", async (_, letters) => {
    const long = [pages(30, letters)];
    const money = wallet();
    await readFree("t", long, money.hold, pretendVercel({ input: mostTokens(long), output: 12_000 }).ask);
    expect(money.total()).toBeLessThan(DAILY_LIMIT);
    expect(costOfTokens(185_000, 12_000)).toBeLessThan(DAILY_LIMIT);
  });
  test("stops before paying for files that are too long", async () => {
    const money = wallet();
    await expect(readFree("t", [pages(30, 10_000)], money.hold, pretendVercel().ask)).rejects.toThrow(/fewer pages/);
    expect(money.total()).toBe(0);
  });

  test("when the credit is gone, says so and stops offering free reads for the day", async () => {
    const money = wallet();
    const error = await failure(readFree("t", files, money.hold, pretendVercel({ status: 402, error: { type: "insufficient_funds" } }).ask));
    expect(explainFree(error)).toMatch(/used up for now/);
    expect(await freeReading(money.counter, LEAST_HOLD)).toBe("used up");
  });

  test.each([
    [400, /went wrong/, 0],
    [401, /isn't working right now/, 0],
    [403, /isn't working right now/, 0],
    [429, /busy/, 0],
    // It may have been charged before it broke, so the most it could cost stays counted.
    [503, /busy/, "held"],
  ] as const)("explains being turned away with %i", async (status, message, left) => {
    const money = wallet();
    const error = await failure(readFree("t", files, money.hold, pretendVercel({ status, error: { type: "some_type", param: "input", message: "secret words from a file" } }).ask));
    expect(explainFree(error)).toMatch(message);
    expect(money.total()).toBe(left === "held" ? costOfTokens(mostTokens(files), 12_000) : left);
    // This is what gets logged.
    expect(error.message).toBe(`${status} some_type input`);
  });

  test.each([
    ["is cut off", { ended: { status: "incomplete", incomplete_details: { reason: "max_output_tokens" } }, text: '{"files": [' }, /fewer files/],
    ["is blocked", { ended: { status: "incomplete", incomplete_details: { reason: "content_filter" } }, text: "" }, /leaving one out/],
    ["is refused", { refusal: true }, /leaving one out/],
    ["fails", { ended: { status: "failed" } }, /went wrong/],
    ["is empty", { text: "" }, /went wrong/],
    ["isn't JSON", { text: "not json" }, /went wrong/],
    ["doesn't fit", { text: '{"files": []}' }, /went wrong/],
  ])("explains an answer that %s, and still counts it", async (_, reply, message) => {
    const money = wallet();
    const error = await failure(readFree("t", files, money.hold, pretendVercel(reply).ask));
    expect(explainFree(error)).toMatch(message);
    expect(money.total()).toBe(costOfTokens(20_000, 3_000));
  });

  test("keeps the money counted when the connection drops, since some may have been spent", async () => {
    const money = wallet();
    const error = await failure(readFree("t", files, money.hold, () => Promise.reject(new DOMException("late", "TimeoutError"))));
    expect(explainFree(error)).toMatch(/busy/);
    expect(money.total()).toBe(costOfTokens(mostTokens(files), 12_000));
  });
});
