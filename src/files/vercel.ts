import Anthropic from "@anthropic-ai/sdk";
import type { Model } from "./budget.ts";

const GATEWAY = "https://ai-gateway.vercel.sh";

/** Vercel adds a short-lived token to every request it passes to this site. It proves which site is asking, so there is no key to keep. */
export const tokenFrom = (request: Request) => request.headers.get("x-vercel-oidc-token");

/** Claude, paid for from this site's Vercel credit. */
export function claudeThroughVercel(token: string): Anthropic {
  // One try only: a retry after a dropped connection could be paid for twice but counted once.
  return new Anthropic({ apiKey: token, baseURL: GATEWAY, maxRetries: 0, timeout: 280_000 });
}

/** What Vercel needs changed in a request: its own name for the model, and to use Anthropic itself rather than another company that runs Claude. */
export const forVercel = (model: Model) => ({
  model: `anthropic/${model.replace(/-(\d+)$/, ".$1")}`,
  providerOptions: { gateway: { only: ["anthropic"] } },
});

/** The Vercel credit left, in millionths of a dollar. It counts as nothing when Vercel doesn't say. */
export async function creditLeft(token: string | null, ask: typeof fetch = fetch): Promise<number> {
  if (!token) return 0;
  try {
    const response = await ask(`${GATEWAY}/v1/credits`, { headers: { authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(5_000) });
    if (!response.ok) throw new Error(`status ${response.status}`);
    const { balance, token_pass } = (await response.json()) as { balance: string; token_pass?: { remaining: string | null } | null };
    const dollars = Number(balance) + Number(token_pass?.remaining ?? 0);
    if (!Number.isFinite(dollars)) throw new Error("no amount");
    return Math.floor(dollars * 1e6);
  } catch (error) {
    console.error(`Vercel didn't say how much credit is left: ${error instanceof Error ? error.message : "unknown"}`);
    return 0;
  }
}
