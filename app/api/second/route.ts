import { reserve, upstashCounter } from "../../../src/files/budget.ts";
import { TurnedAway, tokenFrom } from "../../../src/files/free.ts";
import type { SecondAnswer } from "../../../src/files/questions.ts";
import { askSecond, explainSecond, SecondRequest } from "../../../src/files/second.ts";

export const maxDuration = 120;

export type SecondReply = { ok: true; answers: SecondAnswer[] } | { ok: false; problem: string };

export async function POST(request: Request) {
  const answer = (body: SecondReply, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
  // Other websites can't spend this site's money through their visitors' browsers.
  if (request.headers.get("sec-fetch-site") === "cross-site") return answer({ ok: false, problem: "Questions can only be sent from this site." }, 403);
  const token = tokenFrom(request);
  const counter = upstashCounter();
  if (!token || !counter) return answer({ ok: false, problem: "The second AI isn't available right now. Look at the words yourself." }, 503);
  const asked = SecondRequest.safeParse(await request.json().catch(() => null));
  if (!asked.success) return answer({ ok: false, problem: "Those pages couldn't be sent. Look at the words yourself." }, 400);
  try {
    return answer({ ok: true, answers: await askSecond(token, asked.data, (most) => reserve(counter, most)) });
  } catch (error) {
    // Only the kind of error is logged. Its message could quote the pages.
    console.error(`The second AI failed: ${error instanceof TurnedAway ? error.message : error instanceof Error ? error.name : "unknown"}`);
    return answer({ ok: false, problem: explainSecond(error) });
  }
}
