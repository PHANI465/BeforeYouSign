import { z } from "zod";
import { base64, heading, INSTRUCTIONS, MAX_OUTPUT, request } from "./ask.ts";
import { costOfTokens, DAILY_LIMIT } from "./budget.ts";
import { checkFacts } from "./check.ts";
import { AskedFacts, type CheckedFacts, ReadFacts } from "./facts.ts";
import { FileProblem, isPicture, type OpenedFile } from "./open.ts";

/** One of the models Vercel's free monthly credit covers. No Claude model is. */
const MODEL = "openai/gpt-5.2";
const URL = "https://ai-gateway.vercel.sh/v1/responses";

/** Vercel adds a short-lived token to every request it passes to this site. It proves which site is asking, so there is no key to keep. */
export const tokenFrom = (request: Request) => request.headers.get("x-vercel-oidc-token");

/** The most a picture can count for: 2048 by 2048 pixels, in squares of 32, times 1.2. */
const PICTURE_TOKENS = 5_000;
/** A PDF page of text has only counted for its words so far. This leaves room for more. */
const PAGE_TOKENS = 1_500;
/** Enough for the most pages a person can send. It also keeps what one read should cost within a day's limit. */
const MAX_INPUT = 185_000;
/** What even the shortest read sets aside. */
export const LEAST_HOLD = costOfTokens(0, MAX_OUTPUT);

/** More than the files should count for, since there is no way to ask first. Text is usually about four letters to a token. */
export function mostTokens(files: OpenedFile[]): number {
  const each = files.flatMap((file) => file.pages.map((text, page) => (isPicture(file, page) ? PICTURE_TOKENS : PAGE_TOKENS) + Math.ceil(text.length / 2)));
  return each.reduce((sum, tokens) => sum + tokens, 4_000);
}

const FORMAT = {
  type: "json_schema",
  name: "facts",
  strict: true,
  schema: z.toJSONSchema(AskedFacts, {
    // Whole numbers come with limits in the quadrillions, which say nothing useful.
    override: ({ jsonSchema }) => {
      delete jsonSchema.minimum;
      delete jsonSchema.maximum;
    },
  }),
};

function contentOf(files: OpenedFile[]) {
  return [
    ...files.flatMap((file, i) => [
      { type: "input_text", text: heading(file, i) },
      file.type === "text/plain"
        ? { type: "input_text", text: `<file>\n${file.pages[0]!}\n</file>` }
        : file.type === "application/pdf"
          ? { type: "input_file", filename: `file-${i + 1}.pdf`, file_data: `data:application/pdf;base64,${base64(file.data)}`, detail: "high" }
          : { type: "input_image", image_url: `data:${file.type};base64,${base64(file.data)}`, detail: "high" },
    ]),
    { type: "input_text", text: request(files) },
  ];
}

/** Holds money for a read before it starts. Returns null when there isn't enough left. */
export type Hold = (most: number) => Promise<{ settle(actual: number): Promise<void> } | null>;

export class NothingLeft extends Error {}
/** Vercel or OpenAI turned the read away. The message holds only their codes, so it is safe to log. */
export class TurnedAway extends Error {
  constructor(
    readonly status: number,
    codes: string,
  ) {
    super(`${status} ${codes}`);
  }
}

interface Answer {
  status?: string;
  incomplete_details?: { reason?: string } | null;
  output?: { type: string; content?: { type: string; text?: string }[] }[];
  usage?: { input_tokens: number; output_tokens: number } | null;
}

/** Reads files with GPT-5.2, paid for from this site's Vercel credit. */
export async function readFree(token: string, files: OpenedFile[], hold: Hold, ask: typeof fetch = fetch): Promise<CheckedFacts> {
  const most = mostTokens(files);
  if (most > MAX_INPUT) throw new FileProblem("There's too much in those files to read at once. Send fewer pages.");
  const held = await hold(costOfTokens(most, MAX_OUTPUT));
  if (!held) throw new NothingLeft();

  // One try only: a retry after a dropped connection could be paid for twice but counted once.
  const response = await ask(URL, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      instructions: INSTRUCTIONS,
      input: [{ type: "message", role: "user", content: contentOf(files) }],
      text: { format: FORMAT },
      reasoning: { effort: "medium" },
      max_output_tokens: MAX_OUTPUT,
      // OpenAI itself, because that is who the page says reads the files.
      providerOptions: { gateway: { only: ["openai"] } },
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(280_000),
  });
  if (!response.ok) {
    const { error } = (await response.json().catch(() => ({}))) as { error?: { type?: string; code?: string; param?: string } };
    // Out of credit: count the day as used up, so nobody else is offered a free read that can't happen.
    if (response.status === 402) await held.settle(DAILY_LIMIT);
    // Any other refusal costs nothing. After a failure on their side some of it may have been charged, so the hold stays.
    else if (response.status < 500) await held.settle(0);
    throw new TurnedAway(response.status, [error?.type, error?.code, error?.param].filter(Boolean).join(" "));
  }
  const answer = (await response.json()) as Answer;
  if (answer.usage) await held.settle(costOfTokens(answer.usage.input_tokens, answer.usage.output_tokens));

  const said = (answer.output ?? []).filter(({ type }) => type === "message").flatMap(({ content }) => content ?? []);
  if (answer.incomplete_details?.reason === "max_output_tokens") throw new FileProblem("There's too much in those files to list at once. Send fewer files.");
  if (answer.incomplete_details?.reason === "content_filter" || said.some(({ type }) => type === "refusal")) throw new FileProblem("The AI wouldn't read those files. Try leaving one out.");
  if (answer.status !== "completed") throw new Error("The answer stopped early.");
  return checkFacts(ReadFacts.parse(JSON.parse(said.map(({ text }) => text ?? "").join(""))), files);
}

/** What to tell the person when a free read fails. */
export function explainFree(error: unknown): string {
  if (error instanceof FileProblem) return error.message;
  const status = error instanceof TurnedAway ? error.status : 0;
  if (error instanceof NothingLeft) return "There isn't enough free reading left today for those files. Send fewer pages, try again tomorrow, or use your own Claude key.";
  if (status === 402) return "Free reads are used up for now. Try again tomorrow, or use your own Claude key.";
  if (status === 401 || status === 403) return "Free reading isn't working right now. You can use your own Claude key.";
  if (status === 429 || status >= 500 || (error instanceof Error && error.name === "TimeoutError")) return "The free reader is busy right now. Wait a minute and try again.";
  return "Something went wrong while reading those files. Try again, or send fewer of them.";
}
