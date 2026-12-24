import Anthropic from "@anthropic-ai/sdk";
import { type FreeReading, freeReading, reserve, upstashCounter } from "../../../src/files/budget.ts";
import type { CheckedFacts } from "../../../src/files/facts.ts";
import { FileProblem, openFiles } from "../../../src/files/open.ts";
import { explain, LEAST_HOLD, readFiles } from "../../../src/files/read.ts";
import { claudeThroughVercel, creditLeft, tokenFrom } from "../../../src/files/vercel.ts";

/** Reading a long set of files can take a few minutes. */
export const maxDuration = 300;

export type FilesAnswer = { ok: true; facts: CheckedFacts } | { ok: false; problem: string };

export async function GET(request: Request) {
  const free: FreeReading = await freeReading(upstashCounter(), await creditLeft(tokenFrom(request)), LEAST_HOLD);
  return Response.json({ free }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const answer = (body: FilesAnswer, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
  // Other websites can't spend this site's money through their visitors' browsers.
  if (request.headers.get("sec-fetch-site") === "cross-site") return answer({ ok: false, problem: "Files can only be sent from this site." }, 403);
  // Free reading needs both a way to pay and a counter to stop it at the daily limit.
  const token = tokenFrom(request);
  const counter = upstashCounter();
  if (!token || !counter) return answer({ ok: false, problem: "Free reading isn't on yet. You can use your own Claude key." }, 503);
  try {
    const form = await request.formData();
    const sent = form.getAll("file").filter((item) => item instanceof File);
    const files = await openFiles(await Promise.all(sent.map(async (file) => ({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) }))));
    return answer({ ok: true, facts: await readFiles(claudeThroughVercel(token), files, { vercel: true, hold: (most) => reserve(counter, most) }) });
  } catch (error) {
    // Only the kind of error is logged. Its message could quote the files.
    if (!(error instanceof FileProblem)) console.error(`Reading files failed: ${error instanceof Error ? error.constructor.name : "unknown"}${error instanceof Anthropic.APIError ? ` ${error.status ?? "(after it started)"} ${error.type ?? ""}` : ""}`);
    return answer({ ok: false, problem: explain(error, false) });
  }
}
