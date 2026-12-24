import { readFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { beforeAll, describe, expect, test, vi } from "vitest";
import { type Counter, costOfTokens, DAILY_LIMIT, reserve, type Model } from "../src/files/budget.ts";
import { checkFacts } from "../src/files/check.ts";
import { AskedFacts, type Facts, ReadFacts } from "../src/files/facts.ts";
import { FileProblem, MAX_FILES, type OpenedFile, openFile, openFiles } from "../src/files/open.ts";
import { explain, type Hold, MODEL, NothingLeft, readFiles } from "../src/files/read.ts";
import { suggestLookup } from "../src/files/suggest.ts";
import { creditLeft, forVercel } from "../src/files/vercel.ts";

const sample = (path: string) => ({ name: path.split("/").at(-1)!, data: new Uint8Array(readFileSync(`samples/${path}`)) });
const text = (name: string, content: string) => ({ name, data: new TextEncoder().encode(content) });
const VIN = "1HGCR2F84DA000001";
const nothing: Facts = { files: [], vins: [], mileage: [], titles: [], accidents: [], repairs: [], problems: [], warranty: [], claims: [], price: [], owners: [] };

describe("opening files", () => {
  test("goes by what a file is, not what it's called", async () => {
    expect((await openFile("photo.jpg", sample("troubled/sale-terms.pdf").data)).type).toBe("application/pdf");
    expect((await openFile("report.pdf", sample("troubled/title-photo.jpg").data)).type).toBe("image/jpeg");
    expect((await openFile("x", text("x", "2013 Accord").data)).type).toBe("text/plain");
  });
  test("gets each page's text, and leaves the file itself whole", async () => {
    const { data, name } = sample("troubled/history-report.pdf");
    const opened = await openFile(name, data);
    expect(opened.pages).toHaveLength(2);
    expect(opened.pages[0]).toContain("112,930 mi");
    expect(opened.pages[1]).toContain("SALVAGE");
    expect(opened.data).toHaveLength(readFileSync("samples/troubled/history-report.pdf").length);
  });
  test("a scan has pages but no text", async () => {
    const { data, name } = sample("tricky/scanned-bill.pdf");
    expect((await openFile(name, data)).pages.map((page) => page.trim())).toEqual([""]);
  });
  test.each([
    ["an empty file", text("a.txt", "")],
    ["a file of spaces", text("a.txt", " \n ")],
    ["a damaged PDF", text("a.pdf", "%PDF-1.7 but not really")],
    ["a program", { name: "a.exe", data: new Uint8Array([0x4d, 0x5a, 0, 0, 1, 2]) }],
  ])("explains what's wrong with %s", async (_, { name, data }) => {
    await expect(openFile(name, data)).rejects.toThrow(FileProblem);
    await expect(openFile(name, data)).rejects.toThrow(name);
  });
  test("stops at the limits", async () => {
    await expect(openFiles([])).rejects.toThrow(/at least one/);
    await expect(openFiles(Array.from({ length: MAX_FILES + 1 }, () => text("a.txt", "a")))).rejects.toThrow(/at most/);
    await expect(openFiles([{ name: "big.txt", data: new Uint8Array(4_000_001).fill(65) }])).rejects.toThrow(/too big/);
  });
});

describe("checking quotes against the files", () => {
  let files: OpenedFile[];
  beforeAll(async () => {
    files = await openFiles([sample("troubled/history-report.pdf"), sample("troubled/listing.txt"), sample("troubled/title-photo.jpg"), sample("tricky/scanned-bill.pdf")]);
  });
  const reading = (reading: number, quote: string, file = 1, page = 1) =>
    checkFacts({ ...nothing, mileage: [{ date: "2023-02-07", reading, unit: "miles", file, page, quote }] }, files).mileage[0]!;

  test("finds a real quote whatever its spacing, and corrects the page", () => {
    expect(reading(96400, "02/07/2023  96,400 mi\nTitle transfer", 1, 2)).toMatchObject({ proof: "found", page: 1 });
  });
  test("catches a quote that isn't there", () => {
    expect(reading(40000, "02/07/2023 40,000 mi Title transfer").proof).toBe("missing");
    expect(reading(96400, "02/07/2023 96,400 mi", 2).proof).toBe("missing");
    expect(reading(96400, "02/07/2023 96,400 mi", 9).proof).toBe("missing");
    expect(reading(96400, "").proof).toBe("missing");
  });
  test("catches a real quote attached to a wrong number", () => {
    expect(reading(69400, "02/07/2023 96,400 mi Title transfer").proof).toBe("missing");
    const vins = checkFacts({ ...nothing, vins: [{ vin: "1HGCR2F84DA000002", file: 1, page: 1, quote: `VIN: ${VIN}` }] }, files).vins;
    expect(vins[0]!.proof).toBe("missing");
  });
  test("says when only a person can check, because the file is a picture", () => {
    expect(reading(112410, "Odometer: 112,410 actual miles", 3).proof).toBe("picture");
    expect(reading(135000, "Odometer: 135,000 km", 4).proof).toBe("picture");
  });
  test("lists every file, even one Claude skipped", () => {
    const listed = checkFacts({ ...nothing, files: [{ file: 1, kind: "history report", problem: "" }] }, files).files;
    expect(listed.map(({ kind }) => kind)).toEqual(["history report", "other", "other", "other"]);
    expect(listed[1]!.problem).toMatch(/didn't mention/);
  });
});

describe("the format Claude is asked for", () => {
  const schema = JSON.stringify(zodOutputFormat(AskedFacts).schema);
  test("stays inside what every Claude model accepts", () => {
    expect((schema.match(/"anyOf"|"type":\[/g) ?? []).length).toBeLessThanOrEqual(16);
    expect(schema).not.toMatch(/"(nullable|oneOf|minimum|maximum|maxItems|exclusiveMinimum)"/);
  });
  test("accepts a choice in different capitals, but not a different choice", () => {
    const warranty = (kind: string) => ReadFacts.safeParse({ ...nothing, warranty: [{ kind, what: "", file: 1, page: 1, quote: "AS IS" }] });
    expect(warranty("As Is").data?.warranty[0]?.kind).toBe("as is");
    expect(warranty("lifetime").success).toBe(false);
  });
});

/** The real library, talking to a pretend Claude. */
function pretendClaude(reply: { facts?: Facts; text?: string; stop?: string; tokens?: number; output?: number; status?: number; error?: { type: string; message: string }; cutOff?: boolean }) {
  const sent: { path: string; body: any; key: string | null }[] = [];
  const client = new Anthropic({
    apiKey: "test-key",
    maxRetries: 0,
    fetch: async (url, options) => {
      const path = new URL(String(url)).pathname;
      sent.push({ path, body: JSON.parse(options!.body as string), key: new Headers(options!.headers).get("authorization") });
      if (path.endsWith("/count_tokens")) return Response.json({ input_tokens: reply.tokens ?? 20_000 });
      if (reply.status) return Response.json({ type: "error", error: reply.error ?? { type: "overloaded_error", message: "x" } }, { status: reply.status });
      const events = [
        { type: "message_start", message: { id: "m", type: "message", role: "assistant", model: MODEL, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: reply.tokens ?? 20_000, output_tokens: 1 } } },
        { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "", signature: "" } },
        { type: "content_block_stop", index: 0 },
        { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } },
        { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: reply.text ?? JSON.stringify(reply.facts ?? nothing) } },
        ...(reply.cutOff
          ? [{ type: "error", error: { type: "overloaded_error", message: "x" } }]
          : [{ type: "content_block_stop", index: 1 }, { type: "message_delta", delta: { stop_reason: reply.stop ?? "end_turn", stop_sequence: null }, usage: { output_tokens: reply.output ?? 3_000 } }, { type: "message_stop" }]),
      ];
      return new Response(events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
    },
  });
  return { client, sent };
}
function wallet(spent = 0) {
  let total = spent;
  const counter: Counter = { add: async (_, amount) => (total += amount) };
  const hold: Hold = (most) => reserve(counter, most);
  return { hold, total: () => total };
}

describe("reading files", () => {
  let files: OpenedFile[];
  beforeAll(async () => {
    files = await openFiles([sample("troubled/listing.txt"), sample("troubled/sale-terms.pdf"), sample("troubled/title-photo.jpg")]);
  });

  test("sends every file, and returns checked facts", async () => {
    const { client, sent } = pretendClaude({ facts: { ...nothing, vins: [{ vin: VIN, file: 1, page: 1, quote: `VIN ${VIN}` }], price: [{ dollars: 9800, file: 1, page: 1, quote: "First $9,800 takes it." }] } });
    const facts = await readFiles(client, files);
    expect(facts.vins[0]!.proof).toBe("found");
    expect(facts.price[0]!.proof).toBe("found");
    const content = sent.at(-1)!.body.messages[0].content;
    expect(content.map((block: any) => block.source?.media_type).filter(Boolean)).toEqual(["text/plain", "application/pdf", "image/jpeg"]);
    expect(Buffer.from(content[3].source.data, "base64").equals(readFileSync("samples/troubled/sale-terms.pdf"))).toBe(true);
    expect(sent.map(({ key }) => key)).toEqual(["Bearer test-key", "Bearer test-key"]);
    // File names come from the person's computer and aren't needed.
    expect(JSON.stringify(sent)).not.toContain("listing.txt");
  });

  test("counts what it really cost", async () => {
    const money = wallet();
    await readFiles(pretendClaude({ tokens: 20_000, output: 3_000 }).client, files, { hold: money.hold });
    expect(money.total()).toBe(costOfTokens(MODEL, 20_000, 3_000));
  });

  test("doesn't call Claude when the day's money can't cover the worst case", async () => {
    const money = wallet(DAILY_LIMIT - 300_000);
    const { client, sent } = pretendClaude({});
    await expect(readFiles(client, files, { hold: money.hold })).rejects.toThrow(NothingLeft);
    expect(sent.map(({ path }) => path)).toEqual(["/v1/messages/count_tokens"]);
    expect(money.total()).toBe(DAILY_LIMIT - 300_000);
  });

  test("even the longest read allowed fits in a day's money", async () => {
    const money = wallet();
    await readFiles(pretendClaude({ tokens: 100_000, output: 12_000 }).client, files, { hold: money.hold });
    expect(money.total()).toBeLessThan(DAILY_LIMIT);
  });

  test("stops before paying for files that are too long", async () => {
    const money = wallet();
    await expect(readFiles(pretendClaude({ tokens: 100_001 }).client, files, { hold: money.hold })).rejects.toThrow(/fewer pages/);
    expect(money.total()).toBe(0);
  });

  test("gives the money back when Claude turns the request away", async () => {
    const money = wallet();
    const error = await readFiles(pretendClaude({ status: 529 }).client, files, { hold: money.hold }).catch((error: unknown) => error);
    expect(money.total()).toBe(0);
    expect(explain(error, false)).toMatch(/busy/);
  });

  test("asks Vercel for Anthropic's own Claude, at the same price", async () => {
    const money = wallet();
    const { client, sent } = pretendClaude({});
    await readFiles(client, files, { vercel: true, hold: money.hold });
    expect(sent.map(({ body }) => [body.model, body.providerOptions])).toEqual(Array(2).fill(["anthropic/claude-opus-5.6", { gateway: { only: ["anthropic"] } }]));
    expect(money.total()).toBe(costOfTokens(MODEL, 20_000, 3_000));
    expect(["claude-sonnet-5-6", "claude-haiku-5-5"].map((model) => forVercel(model as Model).model)).toEqual(["anthropic/claude-sonnet-5.6", "anthropic/claude-haiku-5.5"]);
  });

  test.each([
    [402, "quota_for_entity_exceeded", "Project budget exceeded. Current spend: $35.00, limit: $35.00."],
    [400, "invalid_request_error", "You have reached your specified workspace API usage limits. You will regain access on 2027-01-01 at 00:00 UTC."],
    [400, "invalid_request_error", "Your credit balance is too low to access the Anthropic API."],
    [429, "rate_limit_error", "You have reached your API usage limits: your organization has crossed its monthly API usage threshold."],
  ])("says so when the money has run out: %i %s", async (status, type, message) => {
    const money = wallet();
    const error = await readFiles(pretendClaude({ status, error: { type, message } }).client, files, { hold: money.hold }).catch((error: unknown) => error);
    expect(explain(error, true)).toMatch(/no credit left, or has reached its spending limit/);
    expect(explain(error, false)).toMatch(/isn't working right now/);
    expect(money.total()).toBe(0);
  });

  test("explains a key that covers a whole organization", async () => {
    const message = "This API key is not scoped to a workspace, so this request must include the anthropic-workspace-id header.";
    const error = await readFiles(pretendClaude({ status: 400, error: { type: "invalid_request_error", message } }).client, files).catch((error: unknown) => error);
    expect(explain(error, true)).toMatch(/single workspace/);
  });

  test("keeps the money counted when it breaks part way, since some was spent", async () => {
    const money = wallet();
    await expect(readFiles(pretendClaude({ cutOff: true }).client, files, { hold: money.hold })).rejects.toThrow();
    expect(money.total()).toBeGreaterThan(costOfTokens(MODEL, 20_000, 12_000));
  });

  test.each([
    ["max_tokens", /fewer files/],
    ["refusal", /leaving one out/],
  ])("explains an answer that ends with %s, and still counts it", async (stop, message) => {
    const money = wallet();
    await expect(readFiles(pretendClaude({ stop, text: '{"files": [' }).client, files, { hold: money.hold })).rejects.toThrow(message);
    expect(money.total()).toBe(costOfTokens(MODEL, 20_000, 3_000));
  });

  test.each(["", "not json", '{"files": []}'])("never shows an answer that doesn't fit: %j", async (reply) => {
    const error = await readFiles(pretendClaude({ text: reply }).client, files).catch((error: unknown) => error);
    expect(error).toBeInstanceOf(Error);
    expect(explain(error, true)).toMatch(/went wrong/);
  });
});

describe("looking the car up from its files", () => {
  const at = { file: 1, page: 1, quote: "" };
  const suggest = (vins: [string, "found" | "missing" | "picture"][], mileage: [string, number, "miles" | "km", ("found" | "missing")?][] = []) =>
    suggestLookup({
      ...checkFacts(nothing, []),
      vins: vins.map(([vin, proof]) => ({ vin, proof, ...at })),
      mileage: mileage.map(([date, reading, unit, proof = "found"]) => ({ date, reading, unit, proof, ...at })),
    });

  test("uses the VIN most files agree on, however it is spaced", () => {
    expect(suggest([["1HGCR2F85DA000184", "found"], ["1HGCR2F84DA000001", "found"], ["1hgcr2f84 da000001", "picture"]])?.vin).toBe(VIN);
  });
  test("ignores a VIN that isn't in the file or can't be right", () => {
    expect(suggest([[VIN, "missing"]])).toBeNull();
    expect(suggest([["1HGCR2F84DA00000", "found"]])).toBeNull();
  });
  test("uses the latest reading, in miles", () => {
    expect(suggest([[VIN, "found"]], [["2024-05-17", 135000, "km"], ["2021-04-09", 61200, "miles"], ["2026-01-01", 999, "miles", "missing"], ["", 5, "miles"]])?.miles).toBe(83885);
    expect(suggest([[VIN, "found"]])?.miles).toBeNull();
  });
});

describe("Vercel credit", () => {
  const says = (body: unknown, status = 200) => (async () => Response.json(body, { status })) as typeof fetch;
  test.each<[unknown, number]>([
    [{ balance: "9.50", token_pass: null, total_used: "0.50" }, 9_500_000],
    [{ balance: "0", token_pass: { remaining: "1.25" } }, 1_250_000],
    [{ balance: "0", token_pass: { remaining: null } }, 0],
  ])("reads %j", async (body, left) => expect(await creditLeft("token", says(body))).toBe(left));
  test("counts as nothing without a token, or when Vercel doesn't say", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await creditLeft(null, says({ balance: "9" }))).toBe(0);
    expect(await creditLeft("token", says({ error: "no" }, 401))).toBe(0);
    expect(await creditLeft("token", says({}))).toBe(0);
    expect(await creditLeft("token", () => Promise.reject(new Error("down")))).toBe(0);
    expect(log).toHaveBeenCalledTimes(3);
    log.mockRestore();
  });
});
