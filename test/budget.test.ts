import { afterEach, describe, expect, test, vi } from "vitest";
import { costOfTokens, type Counter, DAILY_LIMIT, freeReading, reserve, upstashCounter } from "../src/files/budget.ts";

/** Adds in one step, like Redis, but answers late and out of order, like a network. */
function memoryCounter(): Counter & { totals: Map<string, number> } {
  const totals = new Map<string, number>();
  return {
    totals,
    async add(day, amount) {
      const total = (totals.get(day) ?? 0) + amount;
      totals.set(day, total);
      await new Promise((resolve) => setTimeout(resolve, Math.random() * 3));
      return total;
    },
  };
}
const DAY = "2026-12-23";

describe("the daily limit", () => {
  test("prices match Claude's price list", () => {
    expect(costOfTokens("claude-opus-5-6", 1_000_000, 0)).toBe(4_000_000);
    expect(costOfTokens("claude-opus-5-6", 40_000, 4_000)).toBe(240_000);
    expect(costOfTokens("claude-haiku-5-5", 40_000, 4_000)).toBe(6_000);
  });

  test("a hundred people at once can't spend past it", async () => {
    const counter = memoryCounter();
    const granted = (await Promise.all(Array.from({ length: 100 }, () => reserve(counter, 300_000, DAY)))).filter((grant) => grant !== null);
    // Refused requests hold their amount for a moment, so fewer than the full three may get through, but never more.
    expect(granted.length).toBeGreaterThan(0);
    expect(granted.length * 300_000).toBeLessThanOrEqual(DAILY_LIMIT);
    expect(counter.totals.get(DAY)).toBe(granted.length * 300_000);
  });

  test("only what was really spent stays counted", async () => {
    const counter = memoryCounter();
    const grant = (await reserve(counter, 400_000, DAY))!;
    await grant.settle(123_456.2);
    await grant.settle(999_999);
    expect(counter.totals.get(DAY)).toBe(123_457);
  });

  test("refuses the request that would go over, and allows it the next day", async () => {
    const counter = memoryCounter();
    await counter.add(DAY, 800_000);
    expect(await reserve(counter, 200_001, DAY)).toBeNull();
    expect(await reserve(counter, 200_000, DAY)).not.toBeNull();
    expect(await reserve(counter, 200_000, "2026-12-24")).not.toBeNull();
  });

  test.each([0, -5, 1.5, NaN, Infinity])("won't reserve %s", async (amount) => {
    await expect(reserve(memoryCounter(), amount, DAY)).rejects.toThrow();
  });
});

describe("the counter on Upstash", () => {
  const env = { KV_REST_API_URL: "https://counter.example", KV_REST_API_TOKEN: "test-token" };
  afterEach(() => vi.unstubAllGlobals());

  test("is missing until the site has one", () => {
    expect(upstashCounter({})).toBeNull();
    expect(upstashCounter({ KV_REST_API_URL: env.KV_REST_API_URL })).toBeNull();
  });

  test("adds to the day's total in one step", async () => {
    const asked = vi.fn(async (..._: [string, RequestInit]) => Response.json([{ result: 240_000 }, { result: 1 }]));
    vi.stubGlobal("fetch", asked);
    expect(await upstashCounter(env)!.add(DAY, 240_000)).toBe(240_000);
    const [url, options] = asked.mock.calls[0]!;
    expect(url).toBe("https://counter.example/multi-exec");
    expect(JSON.parse(options.body as string)).toEqual([["INCRBY", `spent:${DAY}`, "240000"], ["EXPIRE", `spent:${DAY}`, "172800"]]);
  });

  test.each([
    ["an error", Response.json({ error: "nope" }, { status: 401 })],
    ["an error inside a normal answer", Response.json([{ error: "nope" }])],
    ["something that isn't JSON", new Response("<html>")],
  ])("nothing is spent when it answers with %s", async (_, answer) => {
    vi.stubGlobal("fetch", async () => answer);
    await expect(reserve(upstashCounter(env)!, 100, DAY)).rejects.toThrow(/counter/);
  });
});

describe("whether free reading is on", () => {
  const spent = (total: number): Counter => ({ add: async (_, amount) => total + amount });
  test.each([
    [0, "ready"],
    [760_000, "ready"],
    [760_001, "used up"],
    [1_000_000, "used up"],
  ] as const)("after %i millionths of a dollar: %s", async (total, state) => {
    expect(await freeReading(spent(total), 5_000_000, 240_000)).toBe(state);
  });
  test("is off without enough credit, without a counter, or when the counter doesn't answer", async () => {
    const broken: Counter = { add: () => Promise.reject(new Error("no answer")) };
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await freeReading(spent(0), 239_999, 240_000)).toBe("off");
    expect(await freeReading(null, 5_000_000, 240_000)).toBe("off");
    expect(await freeReading(broken, 5_000_000, 240_000)).toBe("off");
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });
});
