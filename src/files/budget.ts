/** Everything here is in millionths of a dollar, so the shared counter only ever handles whole numbers. */
export const DAILY_LIMIT = 500_000;

/** Dollars per million tokens, which is also millionths of a dollar per token. */
export interface Price {
  input: number;
  output: number;
}
const GPT_5_2: Price = { input: 1.75, output: 14 };

export const costOfTokens = (input: number, output: number, price = GPT_5_2) => Math.ceil(input * price.input + output * price.output);

/** A shared counter: adds to the day's total and returns the new total. */
export interface Counter {
  add(day: string, amount: number): Promise<number>;
}

export const today = () => new Date().toISOString().slice(0, 10);

/**
 * Sets money aside before it is spent. Adding first and checking after means two people at once can't both slip under
 * the limit. Returns null when the day's money doesn't cover the most this could cost.
 */
export async function reserve(counter: Counter, most: number, day = today(), limit = DAILY_LIMIT): Promise<{ settle(actual: number): Promise<void> } | null> {
  if (!Number.isSafeInteger(most) || most <= 0) throw new Error("A reservation has to be a whole, positive amount.");
  const total = await counter.add(day, most);
  if (total > limit) {
    await counter.add(day, -most);
    return null;
  }
  let settled = false;
  return {
    async settle(actual) {
      if (settled) return;
      settled = true;
      await counter.add(day, Math.ceil(actual) - most);
    },
  };
}

export type FreeReading = "ready" | "used up" | "off";

/** Whether a free read could start now. `least` is what the smallest read sets aside. A counter that doesn't answer turns free reading off. */
export async function freeReading(counter: Counter | null, least: number, day = today(), limit = DAILY_LIMIT): Promise<FreeReading> {
  if (!counter) return "off";
  const spent = await counter.add(day, 0).catch((error: unknown) => {
    console.error(`The spending counter failed: ${error instanceof Error ? error.message : "unknown"}`);
    return null;
  });
  if (spent === null) return "off";
  return spent + least > limit ? "used up" : "ready";
}

const TWO_DAYS = 172_800;

/** The counter on Upstash Redis, or null when the site hasn't been given one. */
export function upstashCounter(env: Record<string, string | undefined> = process.env): Counter | null {
  const url = env.KV_REST_API_URL;
  const token = env.KV_REST_API_TOKEN;
  if (!url || !token) return null;
  return {
    async add(day, amount) {
      const key = `spent:${day}`;
      const response = await fetch(`${url}/multi-exec`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify([["INCRBY", key, String(amount)], ["EXPIRE", key, String(TWO_DAYS)]]),
        cache: "no-store",
        signal: AbortSignal.timeout(5_000),
      });
      const body = (await response.json().catch(() => null)) as { result?: unknown }[] | null;
      const total = Array.isArray(body) ? body[0]?.result : undefined;
      if (!response.ok || typeof total !== "number" || !Number.isFinite(total)) throw new Error(`The spending counter gave an unexpected answer (${response.status}).`);
      return total;
    },
  };
}
