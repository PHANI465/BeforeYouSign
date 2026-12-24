import Anthropic from "@anthropic-ai/sdk";
import { type FreeReading, freeReading, reserve, upstashCounter } from "../../../src/files/budget.ts";
import type { CheckedFacts } from "../../../src/files/facts.ts";
import { FileProblem, openFiles } from "../../../src/files/open.ts";
import { explain, LEAST_HOLD, readFiles } from "../../../src/files/read.ts";

/** Reading a long set of files can take a few minutes. */
export const maxDuration = 300;

export type FilesAnswer = { ok: true; facts: CheckedFacts } | { ok: false; problem: string };

/** Free reading needs both a key to pay with and a counter to stop it at the daily limit. */
function setUp() {
  const counter = upstashCounter();
  const apiKey = process.env.ANTHROPIC_API_KEY;
  // One try only: a retry after a dropped connection could be paid for twice but counted once.
  return counter && apiKey ? { counter, client: new Anthropic({ apiKey, maxRetries: 0, timeout: 280_000 }) } : null;
}

export async function GET() {
  const free: FreeReading = await freeReading(upstashCounter(), Boolean(process.env.ANTHROPIC_API_KEY), LEAST_HOLD);
  return Response.json({ free }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const answer = (body: FilesAnswer, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
  // Other websites can't spend this site's money through their visitors' browsers.
  if (request.headers.get("sec-fetch-site") === "cross-site") return answer({ ok: false, problem: "Files can only be sent from this site." }, 403);
  const ready = setUp();
  if (!ready) return answer({ ok: false, problem: "Free reading isn't on yet. You can use your own Claude key." }, 503);
  try {
    const form = await request.formData();
    const sent = form.getAll("file").filter((item) => item instanceof File);
    const files = await openFiles(await Promise.all(sent.map(async (file) => ({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) }))));
    return answer({ ok: true, facts: await readFiles(ready.client, files, (most) => reserve(ready.counter, most)) });
  } catch (error) {
    // Only the kind of error is logged. Its message could quote the files.
    if (!(error instanceof FileProblem)) console.error(`Reading files failed: ${error instanceof Error ? error.constructor.name : "unknown"}${error instanceof Anthropic.APIError ? ` ${error.status ?? "(after it started)"}` : ""}`);
    return answer({ ok: false, problem: explain(error, false) });
  }
}
